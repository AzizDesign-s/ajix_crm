-- Serialize operator changes for one organization's module configuration.
-- A written generation fence also rejects stale repeatable-read/serializable
-- transactions instead of allowing two inconsistent prerequisite decisions.
create table private.workspace_module_change_fences (
  organization_id uuid primary key references public.organizations(id) on delete cascade,
  generation bigint not null default 1
);
alter table private.workspace_module_change_fences enable row level security;
revoke all on private.workspace_module_change_fences from public,anon,authenticated;
create function private.lock_module_changes(p_org uuid)
returns void language sql volatile security definer set search_path='' as $$
  insert into private.workspace_module_change_fences(organization_id) values(p_org)
  on conflict(organization_id) do update set generation=private.workspace_module_change_fences.generation+1
$$;
revoke all on function private.lock_module_changes(uuid) from public,anon,authenticated;

create or replace function public.set_module_activation(p_org uuid, p_module text, p_active boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_missing text;
  v_dependent text;
begin
  if not (private.has_platform_permission('modules.manage') or private.crm_allowed(p_org, 'settings', 'settings.manage', true)) then
    perform private.forbid();
  end if;
  if p_active is null or not exists(select 1 from public.organizations o where o.id=p_org)
    or not exists(select 1 from public.modules m where m.key=p_module) then
    perform private.fail('Invalid module activation.');
  end if;
  perform private.lock_module_changes(p_org);
  if not (private.has_platform_permission('modules.manage') or private.crm_allowed(p_org,'settings','settings.manage',true)) then
    perform private.forbid();
  end if;
  if exists (select 1 from public.modules m where m.key = p_module and m.category = 'system') then
    perform private.fail('System modules cannot be deactivated.');
  end if;
  if p_active then
    if not private.module_entitled(p_org, p_module) then
      perform private.fail('This module is not included in the current subscription.');
    end if;
    select string_agg(d.depends_on, ', ') into v_missing
    from public.module_dependencies d
    where d.module_key = p_module and not private.module_enabled(p_org, d.depends_on)
      and not exists (select 1 from public.modules m where m.key = d.depends_on and m.category = 'system');
    if v_missing is not null then
      perform private.fail('Activate the required modules first: ' || v_missing);
    end if;
  else
    select string_agg(d.module_key, ', ') into v_dependent
    from public.module_dependencies d
    join public.organization_module_activations a on a.organization_id = p_org and a.module_key = d.module_key and a.is_active
    where d.depends_on = p_module;
    if v_dependent is not null then
      perform private.fail('Deactivate the dependent modules first: ' || v_dependent);
    end if;
  end if;

  if coalesce((select a.is_active from public.organization_module_activations a
    where a.organization_id=p_org and a.module_key=p_module),false)=p_active then return; end if;
  insert into public.organization_module_activations (organization_id, module_key, is_active, changed_by, changed_at)
  values (p_org, p_module, p_active, (select auth.uid()), now())
  on conflict (organization_id, module_key) do update set is_active = excluded.is_active, changed_by = excluded.changed_by, changed_at = now();
  insert into public.module_activation_history (organization_id, module_key, action, actor_id)
  values (p_org, p_module, case when p_active then 'activated' else 'deactivated' end, (select auth.uid()));
  perform private.log_audit(case when private.is_platform_user() then 'platform' else 'organization' end, p_org,
    case when p_active then 'module.activated' else 'module.deactivated' end, 'modules', null, p_module, null);
end;
$$;

create or replace function public.set_module_entitlement(p_org uuid, p_module text, p_grant_type text, p_reason text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not private.has_platform_permission('modules.manage') then perform private.forbid(); end if;
  if not exists(select 1 from public.organizations o where o.id=p_org)
    or not exists(select 1 from public.modules m where m.key=p_module) then
    perform private.fail('Invalid module entitlement.');
  end if;
  perform private.lock_module_changes(p_org);
  if not private.has_platform_permission('modules.manage') then perform private.forbid(); end if;
  if exists (select 1 from public.modules m where m.key = p_module and m.category = 'system') then
    perform private.fail('System modules are always available.');
  end if;
  if p_grant_type is null then
    delete from public.organization_module_entitlements where organization_id = p_org and module_key = p_module;
  elsif p_grant_type in ('grant', 'revoke') then
    insert into public.organization_module_entitlements (organization_id, module_key, grant_type, reason, created_by)
    values (p_org, p_module, p_grant_type, p_reason, (select auth.uid()))
    on conflict (organization_id, module_key) do update set grant_type = excluded.grant_type, reason = excluded.reason,
      created_by = excluded.created_by, created_at = now(), expires_at = excluded.expires_at;
  else
    perform private.fail('Invalid entitlement type.');
  end if;
  insert into public.module_activation_history (organization_id, module_key, action, actor_id)
  values (p_org, p_module, case p_grant_type when 'grant' then 'entitlement_granted' when 'revoke' then 'entitlement_revoked' else 'entitlement_cleared' end, (select auth.uid()));
  perform private.ensure_module_activations(p_org);
  perform private.log_audit('platform', p_org, 'module.entitlement_' || coalesce(p_grant_type, 'cleared'), 'modules', null, p_module, null);
end;
$$;
