-- The generation belongs to one workspace. All workloads affecting this proposal
-- (including trusted bulk/intake/automation writers) cross the same fence.
create table private.lead_assignment_generation (
  organization_id uuid primary key references public.organizations(id) on delete cascade,
  generation bigint not null default 0
);
alter table private.lead_assignment_generation enable row level security;
revoke all on private.lead_assignment_generation from public,anon,authenticated,service_role;

insert into private.lead_assignment_generation(organization_id) select id from public.organizations;
create function private.initialize_lead_assignment_generation() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  insert into private.lead_assignment_generation(organization_id) values(new.id) on conflict do nothing;
  return null;
end;
$$;
revoke all on function private.initialize_lead_assignment_generation() from public,anon,authenticated,service_role;
create trigger initialize_lead_assignment_generation after insert on public.organizations
for each row execute function private.initialize_lead_assignment_generation();

create function private.bump_lead_assignment_generation() returns trigger
language plpgsql security definer set search_path='' as $$
declare
  old_org uuid;
  new_org uuid;
  scope uuid;
begin
  if tg_op <> 'INSERT' then old_org:=old.organization_id; end if;
  if tg_op <> 'DELETE' then new_org:=new.organization_id; end if;
  if tg_op='UPDATE' then
    if tg_table_name='leads' then
      if (old.organization_id,old.owner_id,old.status_id,old.archived_at,old.converted_at,old.deleted_at)
         is not distinct from
         (new.organization_id,new.owner_id,new.status_id,new.archived_at,new.converted_at,new.deleted_at) then
        return null;
      end if;
    elsif (old.organization_id,old.category) is not distinct from (new.organization_id,new.category) then
      return null;
    end if;
  end if;
  for scope in select distinct v from unnest(array[old_org,new_org]) v where v is not null order by v loop
    -- Workspace cascade deletion need not preserve its counter.
    insert into private.lead_assignment_generation(organization_id,generation)
    select scope,1 where exists(select 1 from public.organizations where id=scope)
    on conflict(organization_id) do update set generation=lead_assignment_generation.generation+1;
  end loop;
  return null;
end;
$$;
revoke all on function private.bump_lead_assignment_generation() from public,anon,authenticated,service_role;
create trigger lead_assignment_workload_generation
after insert or delete or update of organization_id,owner_id,status_id,archived_at,converted_at,deleted_at on public.leads
for each row execute function private.bump_lead_assignment_generation();
create trigger lead_assignment_category_generation
after update of organization_id,category on public.lead_statuses
for each row execute function private.bump_lead_assignment_generation();

create function private.may_confirm_workspace_lead_suggestion(p_org uuid)
returns boolean language sql stable security definer set search_path='' as $$
  select exists(
    select 1 from public.organization_memberships m
    join public.organization_roles r on r.id=m.role_id and r.organization_id=m.organization_id
    where m.organization_id=p_org and m.user_id=(select auth.uid()) and m.status='active'
      and m.license_key='full' and r.is_superuser
  ) and private.permission_scope(p_org,'leads.read')='all'
  and private.crm_allowed(p_org,'leads','leads.assign',true)
  and private.crm_allowed(p_org,'leads','leads.update',true)
$$;
revoke all on function private.may_confirm_workspace_lead_suggestion(uuid) from public,anon,authenticated,service_role;
create function private.workspace_lead_suggestion(p_org uuid,p_lead uuid,p_ceiling integer)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
  lead_owner uuid;
  actor uuid := (select auth.uid());
  candidate_name text;
  candidate_id uuid;
begin
  if actor is null or private.crm_allowed(p_org,'leads','leads.assign',true) is not true
    or private.crm_allowed(p_org,'leads','leads.update',true) is not true
    or not exists (select 1 from public.organization_memberships
       where organization_id=p_org and user_id=actor and license_key='full' and status='active')
    or exists (
      select 1 from public.organization_memberships m
      join public.organization_roles r on r.id=m.role_id and r.organization_id=m.organization_id
      join public.field_permissions f on f.role_id=r.id and f.organization_id=r.organization_id
      where m.organization_id=p_org and m.user_id=actor and not r.is_superuser
        and f.entity='lead' and f.field='owner_id' and f.access<>'edit'
    ) then perform private.forbid(); end if;
  if p_ceiling is null or p_ceiling not between 1 and 500 then
    raise exception 'Invalid workload ceiling' using errcode='22023';
  end if;
  select l.owner_id into lead_owner from public.leads l
  join public.lead_statuses s on s.organization_id=l.organization_id and s.id=l.status_id
  where l.organization_id=p_org and l.id=p_lead and l.deleted_at is null and l.archived_at is null
    and l.converted_at is null and s.category not in ('converted','unqualified')
    and private.crm_can(p_org,'leads','leads.read',l.owner_id,false) is true
    and private.crm_can(p_org,'leads','leads.assign',l.owner_id,true) is true
    and private.crm_can(p_org,'leads','leads.update',l.owner_id,true) is true;
  if not found then perform private.forbid(); end if;

  select p.full_name,m.user_id into candidate_name,candidate_id
  from public.organization_memberships m
  join public.organization_roles r on r.id=m.role_id and r.organization_id=m.organization_id
  join public.profiles p on p.id=m.user_id
  cross join lateral (
    select count(*) as open_leads
    from (
      select l.id from public.leads l
      join public.lead_statuses s on s.organization_id=l.organization_id and s.id=l.status_id
      where l.organization_id=p_org and l.owner_id=m.user_id and l.deleted_at is null
        and l.archived_at is null and l.converted_at is null and s.category not in ('converted','unqualified')
      limit p_ceiling
    ) scoped
  ) load
  where m.organization_id=p_org and m.status='active' and m.license_key='full'
    and m.user_id is distinct from lead_owner and nullif(btrim(p.full_name),'') is not null
    and (r.is_superuser or exists(select 1 from public.role_permissions
      where organization_id=p_org and role_id=r.id and permission_key='leads.read'))
    and private.crm_can(p_org,'leads','leads.read',m.user_id,false) is true
    and private.crm_can(p_org,'leads','leads.assign',m.user_id,true) is true
    and load.open_leads < p_ceiling
  order by load.open_leads,m.user_id limit 1;
  return case when candidate_name is null then jsonb_build_object('status','no_candidate')
    else jsonb_build_object('status','suggested','name',candidate_name,'candidate_id',candidate_id,'source_owner',lead_owner) end;
end;
$$;
revoke all on function private.workspace_lead_suggestion(uuid,uuid,integer) from public,anon,authenticated,service_role;

create or replace function public.preview_workspace_lead_assignment(p_org uuid,p_lead uuid,p_ceiling integer)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
  suggestion jsonb;
  epoch bigint;
begin
  suggestion:=private.workspace_lead_suggestion(p_org,p_lead,p_ceiling);
  if suggestion->>'status' <> 'suggested' then return suggestion; end if;
  if private.may_confirm_workspace_lead_suggestion(p_org) is not true then
    return suggestion-array['candidate_id','source_owner'];
  end if;
  select generation into epoch from private.lead_assignment_generation where organization_id=p_org;
  return suggestion||jsonb_build_object('generation',coalesce(epoch,0)::text);
end;
$$;

create function public.confirm_workspace_lead_suggestion(
  p_org uuid,p_lead uuid,p_expected_owner uuid,p_expected_candidate uuid,p_ceiling integer,p_generation bigint
) returns text language plpgsql security definer set search_path='' as $$
declare
  current_owner uuid;
  epoch bigint;
  suggestion jsonb;
  recipient_role uuid;
  recipient_super boolean;
begin
  if private.may_confirm_workspace_lead_suggestion(p_org) is not true then perform private.forbid(); end if;
  if p_expected_candidate is null or p_generation is null or p_generation<0 then return 'stale'; end if;
  begin
    -- Lead first, matching the ordering of ordinary row writes. On contention
    -- fail stale rather than holding one row while waiting for the workspace.
    select owner_id into current_owner from public.leads
      where id=p_lead and organization_id=p_org and deleted_at is null
        and archived_at is null and converted_at is null
      for update nowait;
    if not found or current_owner is distinct from p_expected_owner then return 'stale'; end if;

    select generation into epoch from private.lead_assignment_generation where organization_id=p_org for update nowait;
    if not found or epoch is distinct from p_generation then return 'stale'; end if;

    -- Fence the active actor's membership/role and selected recipient's membership,
    -- role and explicit read grant if needed. Authority is re-evaluated after locking.
    perform 1 from public.organization_memberships m join public.organization_roles r
      on r.id=m.role_id and r.organization_id=m.organization_id
      where m.organization_id=p_org and m.user_id=(select auth.uid())
        and m.status='active' and m.license_key='full' and r.is_superuser for share of m,r nowait;
    if not found or private.may_confirm_workspace_lead_suggestion(p_org) is not true then perform private.forbid(); end if;
    select r.id,r.is_superuser into recipient_role,recipient_super
      from public.organization_memberships m join public.organization_roles r
        on r.id=m.role_id and r.organization_id=m.organization_id
      where m.organization_id=p_org and m.user_id=p_expected_candidate
        and m.status='active' and m.license_key='full' for share of m,r nowait;
    if not found then return 'stale'; end if;
    if not recipient_super then
      perform 1 from public.role_permissions
        where organization_id=p_org and role_id=recipient_role and permission_key='leads.read' for share nowait;
      if not found then return 'stale'; end if;
    end if;

    suggestion:=private.workspace_lead_suggestion(p_org,p_lead,p_ceiling);
    if suggestion->>'status' <> 'suggested' or (suggestion->>'candidate_id')::uuid is distinct from p_expected_candidate then
      return 'stale';
    end if;

    update public.leads set owner_id=p_expected_candidate,updated_by=(select auth.uid())
    where id=p_lead and organization_id=p_org and owner_id is not distinct from p_expected_owner;
    if not found then return 'stale'; end if;
    perform private.log_audit('organization',p_org,'lead.assignment_suggestion_confirmed','leads',p_lead,null,
      jsonb_build_object('old_owner_id',p_expected_owner,'owner_id',p_expected_candidate,'generation',p_generation));
    return 'assigned';
  exception when lock_not_available or deadlock_detected or serialization_failure then
    return 'stale';
  end;
end;
$$;
revoke all on function public.confirm_workspace_lead_suggestion(uuid,uuid,uuid,uuid,integer,bigint) from public,anon,authenticated,service_role;
grant execute on function public.confirm_workspace_lead_suggestion(uuid,uuid,uuid,uuid,integer,bigint) to authenticated;

