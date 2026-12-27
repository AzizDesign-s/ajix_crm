-- Hosted Supabase does not necessarily install default Data API grants.
-- Existing RLS and authorization RPCs remain authoritative. No raw core CRM,
-- credential, provider, profile-contact, or platform-service grants are added.
grant select (id,organization_id,user_id,role_id,team_id,department_id,joined_at,job_title,status,created_at,branch_id,license_key)
  on public.organization_memberships to authenticated;
grant select (id,organization_id,key,name,description,rank,is_system,is_superuser)
  on public.organization_roles to authenticated;
grant delete on public.organization_roles to authenticated;
grant select (organization_id,role_id,permission_key,scope) on public.role_permissions to authenticated;
grant select (organization_id,role_id,entity,field,access) on public.field_permissions to authenticated;
grant select (key,module_key,action,description,supports_scope,sort_order) on public.permissions to authenticated;
grant select (id,organization_id,name,description,leader_id,department_id) on public.teams to authenticated;
grant insert (organization_id,name,description,leader_id,department_id),update(name,description,leader_id,department_id),delete
  on public.teams to authenticated;
grant select (id,organization_id,kind,email,status,expires_at,role_id,platform_role_id),update(status)
  on public.invitations to authenticated;
grant select (id,full_name) on public.profiles to authenticated;
grant update (full_name,phone,locale,timezone,theme) on public.profiles to authenticated;

grant select (id,organization_id,key,name,name_ar,category,color,sort_order,is_default,is_active,is_system)
  on public.lead_statuses to authenticated;
grant select (id,organization_id,key,name,name_ar,is_active,sort_order)
  on public.lead_sources to authenticated;
grant select (id,organization_id,name,is_default,sort_order,archived_at) on public.pipelines to authenticated;
grant select (id,organization_id,pipeline_id,name,name_ar,kind,probability,sort_order,color,required_fields)
  on public.pipeline_stages to authenticated;
grant select (id,organization_id,name) on public.product_categories to authenticated;
grant select (id,organization_id,name,color) on public.tags to authenticated;
grant select (id,organization_id,entity,key,label,label_ar,field_type,options,is_required,is_active,sort_order)
  on public.custom_field_definitions to authenticated;

grant select(id,organization_id,type,subject,description,status,priority,due_at,start_at,end_at,all_day,owner_id,
  lead_id,contact_id,company_id,deal_id,quotation_id,completed_at,created_at,deleted_at)
  on public.activities to authenticated;
grant insert(organization_id,type,subject,description,status,priority,due_at,start_at,end_at,all_day,location,direction,outcome,duration_minutes,
  recurrence,recurrence_until,recurrence_parent_id,owner_id,lead_id,contact_id,company_id,deal_id,quotation_id,completed_at,completed_by),
 update(type,subject,description,status,priority,due_at,start_at,end_at,all_day,location,direction,outcome,duration_minutes,
  recurrence,recurrence_until,owner_id,lead_id,contact_id,company_id,deal_id,quotation_id,completed_at,completed_by,deleted_at)
  on public.activities to authenticated;

-- Use the member read permission for contact email, but keep names available
-- to existing authorized workspace assignment/name lookups without team.read.
create function public.workspace_member_directory(p_org uuid)
returns table(user_id uuid,name text,email text,role_name text,team_id uuid,status text)
language plpgsql stable security definer set search_path = '' as $$
declare v_email_allowed boolean;
begin
  if (select auth.uid()) is null or not private.is_org_member(p_org) then perform private.forbid(); end if;
  v_email_allowed := private.crm_allowed(p_org,'team','team.read',false);
  return query
    select m.user_id,coalesce(nullif(btrim(p.full_name),''),case when v_email_allowed then p.email::text end,'–'),
      case when v_email_allowed then coalesce(p.email::text,'') else '' end,
      r.name,m.team_id,m.status::text
    from public.organization_memberships m
    join public.organization_roles r on r.id=m.role_id and r.organization_id=m.organization_id
    left join public.profiles p on p.id=m.user_id
    where m.organization_id=p_org and m.license_key='full'
    order by m.created_at,m.user_id limit 1000;
end;
$$;

create function public.workspace_own_profile()
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('full_name',p.full_name,'phone',p.phone,'locale',p.locale,'timezone',p.timezone,
    'theme',p.theme,'email',p.email)
  from public.profiles p where p.id=(select auth.uid());
$$;
revoke all on function public.workspace_member_directory(uuid), public.workspace_own_profile()
  from public,anon,authenticated,service_role;
grant execute on function public.workspace_member_directory(uuid), public.workspace_own_profile() to authenticated;
