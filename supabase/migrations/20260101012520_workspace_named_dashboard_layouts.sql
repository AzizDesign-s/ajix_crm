-- Private named dashboard layouts: presentation settings only, never dashboard data or sharing.
create table private.workspace_named_dashboard_layouts (
  organization_id uuid not null references public.organizations(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  slot int not null check(slot between 1 and 5),
  id uuid not null unique default gen_random_uuid(),
  name text not null check(char_length(name) between 1 and 40),
  layout jsonb not null check(jsonb_typeof(layout)='object' and octet_length(layout::text)<=1024),
  primary key(organization_id,user_id,slot)
);
create unique index workspace_named_dashboard_layouts_name_idx
  on private.workspace_named_dashboard_layouts(organization_id,user_id,lower(name));
alter table private.workspace_named_dashboard_layouts enable row level security;
revoke all on private.workspace_named_dashboard_layouts from public,anon,authenticated,service_role;

-- Same fixed order and current module/field rules as the actual workspace dashboard widgets.
create function private.workspace_dashboard_widget_ids(p_org uuid)
returns text[] language sql stable security definer set search_path='' as $$
  with access_flags as (
    select coalesce(private.crm_allowed(p_org,'dashboard','dashboard.read',false),false) dashboard,
           coalesce(private.crm_allowed(p_org,'leads','leads.read',false),false) leads,
           coalesce(private.crm_allowed(p_org,'deals','deals.read',false),false) deals,
           coalesce(private.crm_allowed(p_org,'quotations','quotations.read',false),false) quotations,
           coalesce(private.crm_allowed(p_org,'activities','activities.read',false),false) activities
  ), visible as (
    select access_flags.*,
      deals and private.workspace_field_visible(p_org,'deal','value') deal_value,
      leads and not exists (
        select 1 from unnest(array['source_id','source','source_key','source_name']) f(name)
        where not private.workspace_field_visible(p_org,'lead',f.name)
      ) lead_sources,
      deals and private.permission_scope(p_org,'deals.read') in ('team','all')
        and not exists (
          select 1 from unnest(array['value','currency','owner_id','status','won_at']) f(name)
          where not private.workspace_field_visible(p_org,'deal',f.name)
        )
        and private.workspace_field_visible(p_org,'profile','full_name')
        and private.workspace_field_visible(p_org,'employee','full_name') leaderboard
    from access_flags
  )
  select coalesce(array_agg(w.id order by w.priority) filter(where v.dashboard and w.allowed),array[]::text[])
  from visible v cross join lateral(values
    (1,'lead-metrics',v.leads),(2,'deal-metrics',v.deals),(3,'quote-metrics',v.quotations),
    (4,'activity-metrics',v.activities),(5,'pipeline',v.deal_value),(6,'agenda',v.activities),
    (7,'lead-status',v.leads),(8,'lead-sources',v.lead_sources),(9,'leaderboard',v.leaderboard),
    (10,'won-trend',v.deal_value),(11,'recent',v.leads or v.deals or v.quotations)
  ) w(priority,id,allowed);
$$;
revoke all on function private.workspace_dashboard_widget_ids(uuid) from public,anon,authenticated,service_role;

create function private.workspace_dashboard_all_widget_ids()
returns text[] language sql immutable set search_path='' as $$
  select array['lead-metrics','deal-metrics','quote-metrics','activity-metrics','pipeline','agenda','lead-status','lead-sources','leaderboard','won-trend','recent']::text[];
$$;
revoke all on function private.workspace_dashboard_all_widget_ids() from public,anon,authenticated,service_role;

create function private.workspace_dashboard_layout_shape_valid(p_layout jsonb)
returns boolean language plpgsql immutable set search_path='' as $$
begin
  if p_layout is null or octet_length(p_layout::text)>1024 or jsonb_typeof(p_layout)<>'object' then return false; end if;
  return (p_layout-array['order','hidden','wide'])='{}'::jsonb
    and (p_layout ?& array['order','hidden'])
    and jsonb_typeof(p_layout->'order')='array' and jsonb_typeof(p_layout->'hidden')='array'
    and (not(p_layout ? 'wide') or jsonb_typeof(p_layout->'wide')='array');
end; $$;
revoke all on function private.workspace_dashboard_layout_shape_valid(jsonb) from public,anon,authenticated,service_role;

create function private.workspace_dashboard_layout_valid(p_layout jsonb,p_ids text[])
returns boolean language plpgsql immutable set search_path='' as $$
begin
  if not private.workspace_dashboard_layout_shape_valid(p_layout) then return false; end if;
  return jsonb_array_length(p_layout->'order')<=11 and jsonb_array_length(p_layout->'hidden')<=11
    and (p_layout->'order') <@ to_jsonb(p_ids) and (p_layout->'hidden') <@ to_jsonb(p_ids)
    and (not (p_layout ? 'wide') or (jsonb_array_length(p_layout->'wide')<=11 and (p_layout->'wide') <@ to_jsonb(p_ids)));
end; $$;
revoke all on function private.workspace_dashboard_layout_valid(jsonb,text[]) from public,anon,authenticated,service_role;

-- Filter saved settings at reopen/duplicate, without rewriting old stored preferences.
-- Deduplicate preserving first occurrence; client appends newly available widgets in its current default order.
create function private.workspace_dashboard_layout_projection(p_layout jsonb,p_ids text[])
returns jsonb language plpgsql immutable set search_path='' as $$
declare key text; projected jsonb:='{}'::jsonb; values_json jsonb;
begin
  if p_layout is null then return null; end if;
  foreach key in array array['order','hidden','wide'] loop
    if p_layout ? key then
      select coalesce(jsonb_agg(x.value order by x.first_position),'[]'::jsonb) into values_json
      from (
        select j.value,min(j.ordinality) first_position
        from jsonb_array_elements_text(p_layout->key) with ordinality j(value,ordinality)
        where j.value=any(p_ids) group by j.value
      ) x;
      projected:=projected||jsonb_build_object(key,values_json);
    end if;
  end loop;
  return projected;
end; $$;
revoke all on function private.workspace_dashboard_layout_projection(jsonb,text[]) from public,anon,authenticated,service_role;

-- Existing singleton remains distinct and explicit, now with current dashboard grant and safe projection.
create or replace function public.workspace_dashboard_preference(p_org uuid,p_operation text,p_layout jsonb default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid:=(select auth.uid()); allowed text[]; result jsonb;
  all_ids constant text[]:=private.workspace_dashboard_all_widget_ids();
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
    when 'read' then
      select layout into result from private.workspace_dashboard_preferences where organization_id=p_org and user_id=actor;
      if not coalesce(private.workspace_dashboard_layout_valid(result,all_ids),false) then return 'null'::jsonb; end if;
      result:=private.workspace_dashboard_layout_projection(result,allowed);
    when 'clear' then
      delete from private.workspace_dashboard_preferences where organization_id=p_org and user_id=actor;
    when 'save' then
      if not private.workspace_dashboard_layout_shape_valid(p_layout)
        then raise exception 'Invalid dashboard layout' using errcode='22023'; end if;
      if not coalesce(private.workspace_dashboard_layout_valid(p_layout,allowed),false)
        then raise exception 'Invalid dashboard widgets' using errcode='22023'; end if;
      result:=private.workspace_dashboard_layout_projection(p_layout,allowed);
      insert into private.workspace_dashboard_preferences(organization_id,user_id,layout)
      values(p_org,actor,result) on conflict(organization_id,user_id) do update set layout=excluded.layout;
    else raise exception 'Invalid operation' using errcode='22023';
  end case;
  return coalesce(result,'null'::jsonb);
end; $$;
revoke all on function public.workspace_dashboard_preference(uuid,text,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.workspace_dashboard_preference(uuid,text,jsonb) to authenticated;

create function public.workspace_named_dashboard_layout(
  p_org uuid,p_operation text,p_id uuid default null,p_name text default null,p_layout jsonb default null
) returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid:=(select auth.uid()); allowed text[]; selected_layout jsonb; selected_name text;
  all_ids constant text[]:=private.workspace_dashboard_all_widget_ids();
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
        cardinality(allowed)>0 and private.workspace_dashboard_layout_valid(v.layout,all_ids)) order by v.slot),'[]'::jsonb)
        into rows from private.workspace_named_dashboard_layouts v where v.organization_id=p_org and v.user_id=actor;
      return jsonb_build_object('status','ok','rows',rows);
    when 'load' then
      if p_id is null or p_name is not null or p_layout is not null or cardinality(allowed)=0
        then return '{"status":"unavailable"}'::jsonb; end if;
      select layout into selected_layout from private.workspace_named_dashboard_layouts
        where organization_id=p_org and user_id=actor and id=p_id;
      if not found or not coalesce(private.workspace_dashboard_layout_valid(selected_layout,all_ids),false)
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
        if not found or not coalesce(private.workspace_dashboard_layout_valid(selected_layout,all_ids),false)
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
end; $$;
revoke all on function public.workspace_named_dashboard_layout(uuid,text,uuid,text,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.workspace_named_dashboard_layout(uuid,text,uuid,text,jsonb) to authenticated;
