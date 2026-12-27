-- Read-only org chart projection. Both sides of each displayed edge must
-- belong to the same visible, bounded set; hidden manager IDs are never returned.
create function public.workspace_reporting_hierarchy(p_org uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
  v_actor uuid := (select auth.uid());
  v_actor_membership uuid;
  v_actor_role public.organization_roles%rowtype;
  v_result jsonb;
begin
  if v_actor is null or coalesce((select auth.jwt())->>'aal','')<>'aal2'
    or not private.crm_allowed(p_org,'team','team.read',false)
    or not private.crm_allowed(p_org,'team','team.manage',false)
    or not exists (select 1 from public.organizations o where o.id=p_org and o.status='active')
  then perform private.forbid(); end if;

  select m.id into v_actor_membership from public.organization_memberships m
    where m.organization_id=p_org and m.user_id=v_actor and m.status='active' and m.license_key='full';
  if not found then perform private.forbid(); end if;
  select r.* into v_actor_role from public.organization_memberships m
    join public.organization_roles r on r.organization_id=p_org and r.id=m.role_id
    where m.organization_id=p_org and m.id=v_actor_membership;
  if not found then perform private.forbid(); end if;

  with visible as materialized (
    select m.id,nullif(btrim(p.full_name),'') as name
    from public.organization_memberships m
    join public.organization_roles r on r.organization_id=p_org and r.id=m.role_id
    left join public.profiles p on p.id=m.user_id
    where m.organization_id=p_org and m.status='active' and m.license_key='full'
      and (m.id=v_actor_membership or
        ((v_actor_role.is_superuser or (not r.is_superuser and r.rank<v_actor_role.rank))
         and private.crm_can(p_org,'team','team.read',m.user_id,false)
         and private.crm_can(p_org,'team','team.manage',m.user_id,false)))
    order by m.id<>v_actor_membership,name nulls last,m.id
    limit 151
  ), shown as materialized (
    select id,name from visible order by id<>v_actor_membership,name nulls last,id limit 150
  )
  select jsonb_build_object(
    'nodes',coalesce((select jsonb_agg(jsonb_build_object('id',e.id,'name',e.name,'manager_id',m.id)
      order by e.name nulls last,e.id)
      from shown e left join private.workspace_reporting_managers edge
      on edge.organization_id=p_org and edge.employee_id=e.id
      left join shown m on m.id=edge.manager_id),'[]'),
    'limited',(select count(*)>150 from visible)
  ) into v_result;
  return v_result;
end;
$$;
revoke all on function public.workspace_reporting_hierarchy(uuid) from public,anon,authenticated,service_role;
grant execute on function public.workspace_reporting_hierarchy(uuid) to authenticated;
