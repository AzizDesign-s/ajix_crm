-- Advisory assignment preview only; never changes ownership or dispatches a workflow.
create function public.preview_workspace_lead_assignment(p_org uuid,p_lead uuid,p_ceiling integer)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
  lead_owner uuid;
  actor uuid := (select auth.uid());
  candidate_name text;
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

  select p.full_name into candidate_name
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
    else jsonb_build_object('status','suggested','name',candidate_name) end;
end;
$$;
revoke all on function public.preview_workspace_lead_assignment(uuid,uuid,integer) from public,anon,authenticated,service_role;
grant execute on function public.preview_workspace_lead_assignment(uuid,uuid,integer) to authenticated;
