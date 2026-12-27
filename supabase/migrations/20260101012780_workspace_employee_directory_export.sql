-- Explicit, ungranted-by-default directory export permission. Existing role editor may delegate it under its normal rank/scope checks.
insert into public.permissions(key,module_key,action,description,supports_scope,sort_order)
values('team.export','team','export','Export permitted employee directory records',true,12)
on conflict(key) do nothing;

create function public.workspace_export_employee_directory(p_org uuid,p_confirm boolean)
returns jsonb language plpgsql security definer set search_path='' as $$
declare v_rows jsonb; v_count int;
begin
  if p_confirm is not true or coalesce((select auth.jwt())->>'aal','')<>'aal2'
    or private.has_full_workspace_membership(p_org) is not true
    or private.crm_allowed(p_org,'team','team.read',false) is not true
    or private.crm_allowed(p_org,'team','team.export',false) is not true then perform private.forbid(); end if;
  -- Limit fields to business directory labels. No email, work phone, identifiers, sessions, or credentials.
  select coalesce(jsonb_agg(x.payload order by x.sort_name,x.sort_id),'[]'::jsonb),count(*) into v_rows,v_count from (
    select coalesce(p.full_name,'') as sort_name,m.id as sort_id,jsonb_build_object('name',coalesce(p.full_name,''),'job_title',m.job_title,
      'role',r.name,'team',t.name,'license',m.license_key,'status',m.status) payload
    from public.organization_memberships m join public.organization_roles r on r.id=m.role_id and r.organization_id=m.organization_id
      left join public.profiles p on p.id=m.user_id
      left join public.teams t on t.id=m.team_id and t.organization_id=m.organization_id
    where m.organization_id=p_org and private.crm_can(p_org,'team','team.read',m.user_id,false) is true
      and private.crm_can(p_org,'team','team.export',m.user_id,false) is true
      and private.workspace_field_visible(p_org,'employee','full_name') is true
      and private.workspace_field_visible(p_org,'profile','full_name') is true
    order by coalesce(p.full_name,''),m.id limit 5001
  ) x;
  if v_count>5000 then raise exception 'Employee directory export exceeds approved limit' using errcode='22023'; end if;
  perform private.log_audit('organization',p_org,'workspace.employee.directory_export','organization_memberships',null,
    'Employee directory CSV prepared',jsonb_build_object('count',v_count));
  return v_rows;
end; $$;
revoke all on function public.workspace_export_employee_directory(uuid,boolean) from public,anon,authenticated,service_role;
grant execute on function public.workspace_export_employee_directory(uuid,boolean) to authenticated;
