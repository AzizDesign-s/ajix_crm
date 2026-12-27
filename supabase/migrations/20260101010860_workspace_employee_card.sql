-- This projection does not include email, contact info, session details or performance metrics.
create function public.workspace_employee_card(p_org uuid,p_membership uuid)
returns jsonb language plpgsql stable security definer set search_path=''
as $$
declare
  v_actor uuid := (select auth.uid());
  v_viewer_role public.organization_roles%rowtype;
  v_target public.organization_memberships%rowtype;
  v_role public.organization_roles%rowtype;
  v_view text;
begin
  if v_actor is null or not private.org_can_read(p_org)
    or not exists(select 1 from public.organizations where id=p_org and status='active')
  then perform private.forbid(); end if;
  select r.* into v_viewer_role from public.organization_memberships m
    join public.organization_roles r on r.organization_id=m.organization_id and r.id=m.role_id
    where m.organization_id=p_org and m.user_id=v_actor and m.status='active' and m.license_key='full';
  if not found then perform private.forbid(); end if;
  select * into v_target from public.organization_memberships m where m.organization_id=p_org and m.id=p_membership;
  if not found then perform private.forbid(); end if;
  select * into v_role from public.organization_roles r where r.organization_id=p_org and r.id=v_target.role_id;
  if not found then perform private.forbid(); end if;

  if v_target.user_id=v_actor then v_view:='own';
  elsif coalesce((select auth.jwt())->>'aal','')='aal2'
    and private.crm_allowed(p_org,'team','team.read',false)
    and private.crm_can(p_org,'team','team.manage',v_target.user_id,true)
    and (v_viewer_role.is_superuser or (not v_role.is_superuser and v_role.rank<v_viewer_role.rank))
  then v_view:='manager';
  else perform private.forbid(); end if;

  return jsonb_build_object(
    'display_name',(select nullif(btrim(p.full_name),'') from public.profiles p where p.id=v_target.user_id),
    'job_title',v_target.job_title,
    'role',v_role.name,'license',v_target.license_key,'status',v_target.status,
    'team',(select t.name from public.teams t where t.organization_id=p_org and t.id=v_target.team_id),
    'department',(select d.name from public.departments d where d.organization_id=p_org and d.id=v_target.department_id),
    'branch',(select b.name from public.workspace_branches b where b.organization_id=p_org and b.id=v_target.branch_id),
    'scope',v_view
  );
end;
$$;
revoke all on function public.workspace_employee_card(uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function public.workspace_employee_card(uuid,uuid) to authenticated;
