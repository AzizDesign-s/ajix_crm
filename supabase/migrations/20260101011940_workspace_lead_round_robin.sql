-- Round-robin cursor advances only under the established tenant generation fence.
create table private.lead_round_robin_cursor(
 organization_id uuid primary key references public.organizations(id) on delete cascade,
 last_owner uuid not null
);
alter table private.lead_round_robin_cursor enable row level security;
revoke all on private.lead_round_robin_cursor from public,anon,authenticated,service_role;
create function private.workspace_lead_round_robin(p_org uuid,p_lead uuid,p_ceiling integer)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
  lead_owner uuid;
  actor uuid := (select auth.uid());
  candidate_name text;
  candidate_id uuid;
  last_owner uuid;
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

  select c.last_owner into last_owner from private.lead_round_robin_cursor c where c.organization_id=p_org;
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
  order by (last_owner is not null and m.user_id<=last_owner),m.user_id limit 1;
  return case when candidate_name is null then jsonb_build_object('status','no_candidate')
    else jsonb_build_object('status','suggested','name',candidate_name,'candidate_id',candidate_id,'source_owner',lead_owner) end;
end;
$$;
revoke all on function private.workspace_lead_round_robin(uuid,uuid,integer) from public,anon,authenticated,service_role;
create function public.preview_workspace_lead_round_robin(p_org uuid,p_lead uuid,p_ceiling integer)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare suggestion jsonb; epoch bigint;
begin
 if private.may_confirm_workspace_lead_suggestion(p_org) is not true then perform private.forbid(); end if;
 suggestion:=private.workspace_lead_round_robin(p_org,p_lead,p_ceiling);
 if suggestion->>'status'<>'suggested' then return suggestion; end if;
 select generation into epoch from private.lead_assignment_generation where organization_id=p_org;
 if not found then return jsonb_build_object('status','no_candidate'); end if;
 return suggestion||jsonb_build_object('generation',epoch::text);
end;
$$;
revoke all on function public.preview_workspace_lead_round_robin(uuid,uuid,integer) from public,anon,authenticated,service_role;
grant execute on function public.preview_workspace_lead_round_robin(uuid,uuid,integer) to authenticated;
create function public.confirm_workspace_lead_round_robin(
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

    suggestion:=private.workspace_lead_round_robin(p_org,p_lead,p_ceiling);
    if suggestion->>'status' <> 'suggested' or (suggestion->>'candidate_id')::uuid is distinct from p_expected_candidate then
      return 'stale';
    end if;

    update public.leads set owner_id=p_expected_candidate,updated_by=(select auth.uid())
    where id=p_lead and organization_id=p_org and owner_id is not distinct from p_expected_owner;
    if not found then return 'stale'; end if;
    insert into private.lead_round_robin_cursor(organization_id,last_owner) values(p_org,p_expected_candidate)
      on conflict(organization_id) do update set last_owner=excluded.last_owner;
    perform private.log_audit('organization',p_org,'lead.assignment_round_robin_confirmed','leads',p_lead,null,
      jsonb_build_object('old_owner_id',p_expected_owner,'owner_id',p_expected_candidate,'generation',p_generation));
    return 'assigned';
  exception when lock_not_available or deadlock_detected or serialization_failure then
    return 'stale';
  end;
end;
$$;
revoke all on function public.confirm_workspace_lead_round_robin(uuid,uuid,uuid,uuid,integer,bigint) from public,anon,authenticated,service_role;
grant execute on function public.confirm_workspace_lead_round_robin(uuid,uuid,uuid,uuid,integer,bigint) to authenticated;

