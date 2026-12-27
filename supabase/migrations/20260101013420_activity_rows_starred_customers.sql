-- Some screens need activity columns that signed-in users cannot read from the table directly (last change,
-- call direction and length, who created it). This returns the rows the table policy allows, with those
-- columns only where field permissions show them.
create function public.workspace_activity_rows(p_org uuid,p_type text default null,p_created_by_me boolean default false)
returns table(id uuid,type text,subject text,status text,priority text,due_at timestamptz,start_at timestamptz,owner_id uuid,lead_id uuid,contact_id uuid,
 company_id uuid,deal_id uuid,quotation_id uuid,recurrence text,recurrence_parent_id uuid,completed_at timestamptz,created_at timestamptz,updated_at timestamptz,
 direction text,duration_minutes integer)
language plpgsql stable security definer set search_path='' as $$
#variable_conflict use_column
declare actor uuid:=(select auth.uid()); changed boolean; way boolean; length boolean;
begin
 if actor is null or not (private.crm_allowed(p_org,'activities','activities.read',false) is true or private.has_support_access(p_org,'activities') is true) then perform private.forbid(); end if;
 if p_created_by_me and private.workspace_field_visible(p_org,'activity','created_by') is not true then perform private.forbid(); end if;
 changed:=private.workspace_field_visible(p_org,'activity','updated_at') is true;
 way:=private.workspace_field_visible(p_org,'activity','direction') is true;
 length:=private.workspace_field_visible(p_org,'activity','duration_minutes') is true;
 return query select a.id,a.type,a.subject,a.status,a.priority,a.due_at,a.start_at,a.owner_id,a.lead_id,a.contact_id,a.company_id,a.deal_id,a.quotation_id,
   a.recurrence,a.recurrence_parent_id,a.completed_at,a.created_at,case when changed then a.updated_at end,case when way then a.direction end,
   case when length then a.duration_minutes end
  from public.activities a where a.organization_id=p_org and a.deleted_at is null and (p_type is null or a.type=p_type)
   and (p_created_by_me is not true or a.created_by=actor)
   and (private.crm_can(p_org,'activities','activities.read',a.owner_id,false) or private.has_support_access(p_org,'activities'));
end; $$;

-- The latest starred contacts and companies this person can still open.
create function public.workspace_starred_customers(p_org uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare actor uuid:=(select auth.uid());
begin
 if actor is null or private.org_can_read(p_org) is not true or private.has_full_workspace_membership(p_org) is not true then perform private.forbid(); end if;
 return coalesce((select jsonb_agg(jsonb_build_object('kind',y.entity_type,'id',y.entity_id,'name',y.label) order by y.created_at desc,y.entity_id) from (
  select x.* from (select f.entity_type,f.entity_id,f.created_at,private.workspace_bookmark_label(p_org,f.entity_type,f.entity_id) label
   from public.favorites f where f.organization_id=p_org and f.user_id=actor and f.entity_type in ('contact','company')
   order by f.created_at desc,f.entity_id limit 50) x where x.label is not null order by x.created_at desc,x.entity_id limit 10) y),'[]');
end; $$;

revoke all on function public.workspace_activity_rows(uuid,text,boolean),public.workspace_starred_customers(uuid) from public,anon,authenticated,service_role;
grant execute on function public.workspace_activity_rows(uuid,text,boolean),public.workspace_starred_customers(uuid) to authenticated;
