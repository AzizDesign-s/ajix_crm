create table private.workspace_lead_owner_capacity(
 organization_id uuid not null,user_id uuid not null,capacity integer not null check(capacity between 1 and 500),
 primary key(organization_id,user_id),
 foreign key(organization_id,user_id) references public.organization_memberships(organization_id,user_id) on delete cascade
);
alter table private.workspace_lead_owner_capacity enable row level security;
revoke all on private.workspace_lead_owner_capacity from public,anon,authenticated,service_role;
create function private.may_manage_lead_owner_capacity(p_org uuid)
returns boolean language sql stable security definer set search_path='' as $$
 select coalesce((select auth.jwt())->>'aal','')='aal2'
  and private.may_confirm_workspace_lead_suggestion(p_org) is true
  and private.crm_allowed(p_org,'settings','settings.manage',true) is true
  and private.crm_allowed(p_org,'team','team.manage',true) is true
$$;
revoke all on function private.may_manage_lead_owner_capacity(uuid) from public,anon,authenticated,service_role;
create function public.workspace_lead_owner_capacities(p_org uuid)
returns table(id uuid,name text,capacity integer)
language plpgsql stable security definer set search_path='' as $$
begin
 if not private.may_manage_lead_owner_capacity(p_org) then perform private.forbid(); end if;
 return query select m.user_id,p.full_name,c.capacity
 from public.organization_memberships m join public.profiles p on p.id=m.user_id
 left join private.workspace_lead_owner_capacity c on c.organization_id=m.organization_id and c.user_id=m.user_id
 where m.organization_id=p_org and m.status='active' and m.license_key='full' and nullif(btrim(p.full_name),'') is not null
 order by p.full_name,m.user_id limit 100;
end;
$$;
create function public.workspace_set_lead_owner_capacity(p_org uuid,p_user uuid,p_capacity integer)
returns text language plpgsql security definer set search_path='' as $$
begin
 if not private.may_manage_lead_owner_capacity(p_org) then perform private.forbid(); end if;
 if p_capacity is not null and p_capacity not between 1 and 500 then perform private.fail('Invalid lead capacity.'); end if;
 begin
  -- Never hold lead locks from this settings path. This is the same tenant fence as confirmations.
  perform 1 from private.lead_assignment_generation where organization_id=p_org for update nowait;
  if not found then perform private.forbid(); end if;
  perform 1 from public.organization_memberships m join public.organization_roles r
    on r.organization_id=m.organization_id and r.id=m.role_id
    where m.organization_id=p_org and m.user_id=(select auth.uid()) and m.status='active' and m.license_key='full'
      and r.is_superuser for share of m,r nowait;
  if not found or not private.may_manage_lead_owner_capacity(p_org) then perform private.forbid(); end if;
  perform 1 from public.organization_memberships where organization_id=p_org and user_id=p_user
    and status='active' and license_key='full' for share nowait;
  if not found then perform private.forbid(); end if;
  if p_capacity is null then
    delete from private.workspace_lead_owner_capacity where organization_id=p_org and user_id=p_user;
  else
    insert into private.workspace_lead_owner_capacity as old(organization_id,user_id,capacity) values(p_org,p_user,p_capacity)
     on conflict(organization_id,user_id) do update set capacity=excluded.capacity where old.capacity is distinct from excluded.capacity;
  end if;
  if not found then return 'unchanged'; end if;
  update private.lead_assignment_generation set generation=generation+1 where organization_id=p_org;
  perform private.log_audit('organization',p_org,'lead.assignment_capacity_configured','organization_memberships',
    (select id from public.organization_memberships where organization_id=p_org and user_id=p_user),null,
    jsonb_build_object('capacity',p_capacity));
  return 'saved';
 exception when lock_not_available or deadlock_detected or serialization_failure then return 'stale';
 end;
end;
$$;
revoke all on function public.workspace_lead_owner_capacities(uuid),public.workspace_set_lead_owner_capacity(uuid,uuid,integer) from public,anon,authenticated,service_role;
grant execute on function public.workspace_lead_owner_capacities(uuid),public.workspace_set_lead_owner_capacity(uuid,uuid,integer) to authenticated;

create or replace function private.workspace_lead_suggestion(p_org uuid,p_lead uuid,p_ceiling integer)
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
    and m.user_id is distinct from lead_owner and nullif(btrim(p.full_name),'') is not null
    and (r.is_superuser or exists(select 1 from public.role_permissions
      where organization_id=p_org and role_id=r.id and permission_key='leads.read'))
    and private.crm_can(p_org,'leads','leads.read',m.user_id,false) is true
    and private.crm_can(p_org,'leads','leads.assign',m.user_id,true) is true
    and load.open_leads < least(p_ceiling,coalesce(cap.capacity,p_ceiling))
  order by load.open_leads,m.user_id limit 1;
  return case when candidate_name is null then jsonb_build_object('status','no_candidate')
    else jsonb_build_object('status','suggested','name',candidate_name,'candidate_id',candidate_id,'source_owner',lead_owner) end;
end;
$$;

create or replace function private.workspace_lead_round_robin(p_org uuid,p_lead uuid,p_ceiling integer)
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
