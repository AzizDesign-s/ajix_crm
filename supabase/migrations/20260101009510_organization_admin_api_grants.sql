-- Org admin reads are narrow and do not expand customer table privileges.
create or replace function public.platform_organization_active_seats(p_org uuid)
returns bigint
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not private.has_platform_permission('organizations.read') then perform private.forbid(); end if;
  return (
    select count(*) from public.organization_memberships m
    where m.organization_id = p_org and m.status = 'active'
  );
end;
$$;

create or replace function public.platform_organization_module_overrides(p_org uuid)
returns table (module_key text, grant_type text)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not (
    private.has_platform_permission('organizations.read') and private.has_platform_permission('modules.read')
  ) then perform private.forbid(); end if;
  return query select e.module_key, e.grant_type
    from public.organization_module_entitlements e
    where e.organization_id = p_org and (e.expires_at is null or e.expires_at > now())
    order by e.module_key;
end;
$$;

revoke execute on function public.platform_organization_active_seats(uuid) from public, anon;
revoke execute on function public.platform_organization_module_overrides(uuid) from public, anon;
grant execute on function public.platform_organization_active_seats(uuid) to authenticated;
grant execute on function public.platform_organization_module_overrides(uuid) to authenticated;

create or replace function public.platform_organization_owner_role(p_org uuid)
returns uuid
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not (
    private.has_platform_permission('organizations.read') and private.has_platform_permission('organizations.manage')
  ) then perform private.forbid(); end if;
  return (
    select r.id from public.organization_roles r join public.organizations o on o.id = r.organization_id
    where r.organization_id = p_org and o.status = 'active' and r.key = 'org_admin' and r.is_system
  );
end;
$$;
revoke execute on function public.platform_organization_owner_role(uuid) from public, anon;
grant execute on function public.platform_organization_owner_role(uuid) to authenticated;

create or replace function public.set_module_entitlement(p_org uuid, p_module text, p_grant_type text, p_reason text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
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
