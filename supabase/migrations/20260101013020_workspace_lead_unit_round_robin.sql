-- Optional team/department pools for the manual round robin. Each pool keeps its own
-- cursor, so confirming within one unit never moves another unit or the workspace rotation.
-- A pool only narrows existing eligibility; it grants no record access.
create table private.lead_round_robin_unit_cursor(
 organization_id uuid not null references public.organizations(id) on delete cascade,
 team_id uuid,
 department_id uuid,
 last_owner uuid not null,
 check(num_nonnulls(team_id,department_id)=1),
 unique(organization_id,team_id),
 unique(organization_id,department_id),
 foreign key(organization_id,team_id) references public.teams(organization_id,id) on delete cascade,
 foreign key(organization_id,department_id) references public.departments(organization_id,id) on delete cascade
);
alter table private.lead_round_robin_unit_cursor enable row level security;
revoke all on private.lead_round_robin_unit_cursor from public,anon,authenticated,service_role;

create function private.workspace_lead_round_robin_scoped(p_org uuid,p_lead uuid,p_ceiling integer,p_team uuid,p_department uuid)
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
  if num_nonnulls(p_team,p_department)>1 then
    raise exception 'Choose one team or department' using errcode='22023';
  end if;
  if (p_team is not null and not exists(select 1 from public.teams t
        where t.organization_id=p_org and t.id=p_team and t.archived_at is null))
    or (p_department is not null and not exists(select 1 from public.departments d
        where d.organization_id=p_org and d.id=p_department and d.archived_at is null))
  then perform private.forbid(); end if;
  select l.owner_id into lead_owner from public.leads l
  join public.lead_statuses s on s.organization_id=l.organization_id and s.id=l.status_id
  where l.organization_id=p_org and l.id=p_lead and l.deleted_at is null and l.archived_at is null
    and l.converted_at is null and s.category not in ('converted','unqualified')
    and private.crm_can(p_org,'leads','leads.read',l.owner_id,false) is true
    and private.crm_can(p_org,'leads','leads.assign',l.owner_id,true) is true
    and private.crm_can(p_org,'leads','leads.update',l.owner_id,true) is true;
  if not found then perform private.forbid(); end if;

  if p_team is null and p_department is null then
    select c.last_owner into last_owner from private.lead_round_robin_cursor c where c.organization_id=p_org;
  else
    select c.last_owner into last_owner from private.lead_round_robin_unit_cursor c
    where c.organization_id=p_org and c.team_id is not distinct from p_team and c.department_id is not distinct from p_department;
  end if;
  select p.full_name,m.user_id into candidate_name,candidate_id
  from public.organization_memberships m
  join public.organization_roles r on r.id=m.role_id and r.organization_id=m.organization_id
  join public.profiles p on p.id=m.user_id
  left join private.workspace_lead_owner_capacity cap on cap.organization_id=m.organization_id and cap.user_id=m.user_id
  cross join lateral (
    select count(*) as open_leads
    from (
      select l.id from public.leads l
      join public.lead_statuses s on s.organization_id=l.organization_id and s.id=l.status_id
      where l.organization_id=p_org and l.owner_id=m.user_id and l.deleted_at is null
        and l.archived_at is null and l.converted_at is null and s.category not in ('converted','unqualified')
      limit least(p_ceiling,coalesce(cap.capacity,p_ceiling))
    ) scoped
  ) load
  where m.organization_id=p_org and m.status='active' and m.license_key='full'
    and (p_team is null or m.team_id=p_team) and (p_department is null or m.department_id=p_department)
    and m.user_id is distinct from lead_owner and nullif(btrim(p.full_name),'') is not null
    and (r.is_superuser or exists(select 1 from public.role_permissions
      where organization_id=p_org and role_id=r.id and permission_key='leads.read'))
    and private.crm_can(p_org,'leads','leads.read',m.user_id,false) is true
    and private.crm_can(p_org,'leads','leads.assign',m.user_id,true) is true
    and load.open_leads < least(p_ceiling,coalesce(cap.capacity,p_ceiling))
  order by (last_owner is not null and m.user_id<=last_owner),m.user_id limit 1;
  return case when candidate_name is null then jsonb_build_object('status','no_candidate')
    else jsonb_build_object('status','suggested','name',candidate_name,'candidate_id',candidate_id,'source_owner',lead_owner) end;
end;
$$;
revoke all on function private.workspace_lead_round_robin_scoped(uuid,uuid,integer,uuid,uuid) from public,anon,authenticated,service_role;

-- The workspace-wide rotation keeps its signature and cursor, sharing one eligibility policy.
create or replace function private.workspace_lead_round_robin(p_org uuid,p_lead uuid,p_ceiling integer)
returns jsonb language sql stable security definer set search_path='' as $$
  select private.workspace_lead_round_robin_scoped(p_org,p_lead,p_ceiling,null,null)
$$;

create function public.preview_workspace_lead_unit_round_robin(p_org uuid,p_lead uuid,p_ceiling integer,p_team uuid,p_department uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare suggestion jsonb; epoch bigint;
begin
 if private.may_confirm_workspace_lead_suggestion(p_org) is not true then perform private.forbid(); end if;
 if num_nonnulls(p_team,p_department) is distinct from 1 then raise exception 'Choose one team or department' using errcode='22023'; end if;
 suggestion:=private.workspace_lead_round_robin_scoped(p_org,p_lead,p_ceiling,p_team,p_department);
 if suggestion->>'status'<>'suggested' then return suggestion; end if;
 select generation into epoch from private.lead_assignment_generation where organization_id=p_org;
 if not found then return jsonb_build_object('status','no_candidate'); end if;
 return suggestion||jsonb_build_object('generation',epoch::text);
end;
$$;
revoke all on function public.preview_workspace_lead_unit_round_robin(uuid,uuid,integer,uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function public.preview_workspace_lead_unit_round_robin(uuid,uuid,integer,uuid,uuid) to authenticated;
create function public.confirm_workspace_lead_unit_round_robin(
  p_org uuid,p_lead uuid,p_expected_owner uuid,p_expected_candidate uuid,p_ceiling integer,p_generation bigint,
  p_team uuid,p_department uuid
) returns text language plpgsql security definer set search_path='' as $$
declare
  current_owner uuid;
  epoch bigint;
  suggestion jsonb;
  recipient_role uuid;
  recipient_super boolean;
begin
  if private.may_confirm_workspace_lead_suggestion(p_org) is not true then perform private.forbid(); end if;
 if num_nonnulls(p_team,p_department) is distinct from 1 then raise exception 'Choose one team or department' using errcode='22023'; end if;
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

    -- Hold the unit against a concurrent archive; membership is already fenced above.
    if p_team is not null then
      perform 1 from public.teams where organization_id=p_org and id=p_team and archived_at is null for share nowait;
    else
      perform 1 from public.departments where organization_id=p_org and id=p_department and archived_at is null for share nowait;
    end if;
    if not found then return 'stale'; end if;

    suggestion:=private.workspace_lead_round_robin_scoped(p_org,p_lead,p_ceiling,p_team,p_department);
    if suggestion->>'status' <> 'suggested' or (suggestion->>'candidate_id')::uuid is distinct from p_expected_candidate then
      return 'stale';
    end if;

    update public.leads set owner_id=p_expected_candidate,updated_by=(select auth.uid())
    where id=p_lead and organization_id=p_org and owner_id is not distinct from p_expected_owner;
    if not found then return 'stale'; end if;
    if p_team is not null then
      insert into private.lead_round_robin_unit_cursor(organization_id,team_id,last_owner) values(p_org,p_team,p_expected_candidate)
        on conflict(organization_id,team_id) do update set last_owner=excluded.last_owner;
    else
      insert into private.lead_round_robin_unit_cursor(organization_id,department_id,last_owner) values(p_org,p_department,p_expected_candidate)
        on conflict(organization_id,department_id) do update set last_owner=excluded.last_owner;
    end if;
    perform private.log_audit('organization',p_org,'lead.assignment_round_robin_confirmed','leads',p_lead,null,
      jsonb_build_object('old_owner_id',p_expected_owner,'owner_id',p_expected_candidate,'generation',p_generation,
        'team_id',p_team,'department_id',p_department));
    return 'assigned';
  exception when lock_not_available or deadlock_detected or serialization_failure then
    return 'stale';
  end;
end;
$$;
revoke all on function public.confirm_workspace_lead_unit_round_robin(uuid,uuid,uuid,uuid,integer,bigint,uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function public.confirm_workspace_lead_unit_round_robin(uuid,uuid,uuid,uuid,integer,bigint,uuid,uuid) to authenticated;
