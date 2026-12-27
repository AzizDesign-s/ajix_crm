-- Every dashboard reader can see the notifications widget, so "has any widget" no longer tells whether a saved
-- layout is useful. A layout is usable when it names at least one widget this person can see, or names none.
create function private.workspace_dashboard_layout_usable(p_layout jsonb,p_allowed text[]) returns boolean
language sql immutable set search_path='' as $$
  select coalesce(cardinality(p_allowed)>0
    and private.workspace_dashboard_layout_valid(p_layout,private.workspace_dashboard_all_widget_ids())
    and (jsonb_array_length(p_layout->'order')+jsonb_array_length(p_layout->'hidden')=0
      or (p_layout->'order') ?| p_allowed or (p_layout->'hidden') ?| p_allowed),false)
$$;
revoke all on function private.workspace_dashboard_layout_usable(jsonb,text[]) from public,anon,authenticated,service_role;

create or replace function private.workspace_preset_usable(p_org uuid,p_kind text,p_settings jsonb) returns boolean
language sql stable security definer set search_path='' as $$
 select coalesce(case p_kind
  when 'dashboard' then private.workspace_dashboard_layout_usable(p_settings,private.workspace_dashboard_widget_ids(p_org))
  when 'reports' then private.workspace_report_settings_valid(p_settings)
  else private.workspace_list_settings_permitted(p_org,p_kind,p_settings) end,false)
$$;

CREATE OR REPLACE FUNCTION public.workspace_named_dashboard_layout(p_org uuid, p_operation text, p_id uuid DEFAULT NULL::uuid, p_name text DEFAULT NULL::text, p_layout jsonb DEFAULT NULL::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare actor uuid:=(select auth.uid()); allowed text[]; selected_layout jsonb; selected_name text;
  rows jsonb; n text; available_slot int;
begin
  if actor is null or not coalesce(private.crm_allowed(p_org,'dashboard','dashboard.read',false),false)
    then perform private.forbid(); end if;
  perform 1 from public.organization_memberships m
  where m.organization_id=p_org and m.user_id=actor and m.status='active' and m.license_key='full'
  for no key update;
  if not found or not coalesce(private.crm_allowed(p_org,'dashboard','dashboard.read',false),false)
    then perform private.forbid(); end if;
  allowed:=private.workspace_dashboard_widget_ids(p_org);
  case p_operation
    when 'list' then
      if p_id is not null or p_name is not null or p_layout is not null then return '{"status":"unavailable"}'::jsonb; end if;
      select coalesce(jsonb_agg(jsonb_build_object('id',v.id,'name',v.name,'available',
        private.workspace_dashboard_layout_usable(v.layout,allowed)) order by v.slot),'[]'::jsonb)
        into rows from private.workspace_named_dashboard_layouts v where v.organization_id=p_org and v.user_id=actor;
      return jsonb_build_object('status','ok','rows',rows);
    when 'load' then
      if p_id is null or p_name is not null or p_layout is not null or cardinality(allowed)=0
        then return '{"status":"unavailable"}'::jsonb; end if;
      select layout into selected_layout from private.workspace_named_dashboard_layouts
        where organization_id=p_org and user_id=actor and id=p_id;
      if not found or not private.workspace_dashboard_layout_usable(selected_layout,allowed)
        then return '{"status":"unavailable"}'::jsonb; end if;
      return jsonb_build_object('status','ok','view',private.workspace_dashboard_layout_projection(selected_layout,allowed));
    when 'delete' then
      if p_id is null or p_name is not null or p_layout is not null then return '{"status":"unavailable"}'::jsonb; end if;
      delete from private.workspace_named_dashboard_layouts where organization_id=p_org and user_id=actor and id=p_id;
      return case when found then '{"status":"ok"}'::jsonb else '{"status":"unavailable"}'::jsonb end;
    when 'save','rename','duplicate' then
      if cardinality(allowed)=0 then return '{"status":"unavailable"}'::jsonb; end if;
      if p_operation='save' then
        if p_id is not null or not coalesce(private.workspace_dashboard_layout_valid(p_layout,allowed),false)
          then return '{"status":"unavailable"}'::jsonb; end if;
        selected_layout:=p_layout;
      else
        if p_id is null or p_layout is null or octet_length(p_layout::text)>256 or jsonb_typeof(p_layout)<>'object'
          then return '{"status":"unavailable"}'::jsonb; end if;
        if not (p_layout ? 'expectedName') or p_layout-array['expectedName']<>'{}'::jsonb
          or jsonb_typeof(p_layout->'expectedName')<>'string' then return '{"status":"unavailable"}'::jsonb; end if;
        select v.name,v.layout into selected_name,selected_layout from private.workspace_named_dashboard_layouts v
        where v.organization_id=p_org and v.user_id=actor and v.id=p_id;
        if not found or not private.workspace_dashboard_layout_usable(selected_layout,allowed)
          then return '{"status":"unavailable"}'::jsonb; end if;
        if selected_name is distinct from p_layout->>'expectedName' then return '{"status":"conflict"}'::jsonb; end if;
      end if;
      if p_name is null or octet_length(p_name)>200 then return '{"status":"name"}'::jsonb; end if;
      n:=regexp_replace(btrim(normalize(p_name)), ' +',' ','g');
      if char_length(n) not between 1 and 40 or n !~ U&'^[[:alpha:]\0620-\063F\0641-\064A\066E-\06D3\06FA-\06FF][[:alpha:][:digit:]\0620-\063F\0641-\065F\0660-\0669\066E-\06D3\06FA-\06FF _-]*$'
        or n ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
        then return '{"status":"name"}'::jsonb; end if;
      if exists(select 1 from private.workspace_named_dashboard_layouts where organization_id=p_org and user_id=actor and lower(name)=lower(n)
        and (p_operation<>'rename' or id<>p_id)) then return '{"status":"duplicate"}'::jsonb; end if;
      if p_operation='rename' then
        update private.workspace_named_dashboard_layouts set name=n where organization_id=p_org and user_id=actor and id=p_id;
        return case when found then '{"status":"ok"}'::jsonb else '{"status":"unavailable"}'::jsonb end;
      end if;
      select min(s) into available_slot from generate_series(1,5) s where not exists(
        select 1 from private.workspace_named_dashboard_layouts where organization_id=p_org and user_id=actor and slot=s);
      if available_slot is null then return '{"status":"limit"}'::jsonb; end if;
      insert into private.workspace_named_dashboard_layouts(organization_id,user_id,slot,name,layout)
      values(p_org,actor,available_slot,n,private.workspace_dashboard_layout_projection(selected_layout,allowed));
      return '{"status":"ok"}'::jsonb;
    else perform private.forbid();
  end case;
  return '{"status":"unavailable"}'::jsonb;
end; $function$
;
