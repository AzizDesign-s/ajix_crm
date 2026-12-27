-- Only Deals is added to the three existing personal settings stores.
alter table private.workspace_saved_list_views drop constraint workspace_saved_list_views_entity_check;
alter table private.workspace_saved_list_views add constraint workspace_saved_list_views_entity_check check(entity in ('leads','contacts','companies','products','deals'));
alter table private.workspace_named_list_views drop constraint workspace_named_list_views_entity_check;
alter table private.workspace_named_list_views add constraint workspace_named_list_views_entity_check check(entity in ('leads','contacts','companies','products','deals'));
alter table private.workspace_table_preferences drop constraint workspace_table_preferences_entity_check;
alter table private.workspace_table_preferences add constraint workspace_table_preferences_entity_check check(entity in ('leads','contacts','companies','products','deals'));

-- Shared structural allowlist for the existing single account preset and the named variants.
create or replace function private.workspace_list_settings_valid(p_entity text,p_settings jsonb)
returns boolean language plpgsql immutable set search_path='' as $$
declare sorts text[]; allowed_filters jsonb;
begin
  case p_entity
    when 'leads' then
      sorts:=array['created_at','full_name','score','priority','next_follow_up_at'];
      allowed_filters:='{"view":["active","converted","archived"],"priority":["low","medium","high","urgent"]}';
    when 'contacts' then sorts:=array['created_at','full_name']; allowed_filters:='{}';
    when 'companies' then
      sorts:=array['created_at','name','industry'];
      allowed_filters:='{"size":["1-10","11-50","51-200","201-500","501-1000","1000+"]}';
    when 'products' then
      sorts:=array['name','created_at','sku'];
      allowed_filters:='{"type":["product","service"],"status":["active","inactive"]}';
    when 'deals' then sorts:=array['created_at','name','expected_close_date']; allowed_filters:='{"status":["open","won","lost"]}';
    else return false;
  end case;
  if p_settings is null or jsonb_typeof(p_settings)<>'object' or octet_length(p_settings::text)>512
    or not (p_settings ?& array['sort','direction','filters'])
    or p_settings-array['sort','direction','filters']<>'{}'::jsonb
    or jsonb_typeof(p_settings->'filters')<>'object'
    or jsonb_typeof(p_settings->'sort') not in ('string','null')
    or jsonb_typeof(p_settings->'direction') not in ('string','null')
    or (p_settings->>'sort' is not null and not ((p_settings->>'sort')=any(sorts)))
    or (p_settings->>'direction' is not null and (p_settings->>'sort' is null or p_settings->>'direction' not in ('asc','desc')))
  then return false; end if;
  return not exists(select 1 from jsonb_each(p_settings->'filters') f(key,value) where jsonb_typeof(f.value)<>'string'
    or not coalesce((allowed_filters->f.key) @> jsonb_build_array(f.value),false));
end; $$;
revoke all on function private.workspace_list_settings_valid(text,jsonb) from public,anon,authenticated,service_role;

create or replace function private.workspace_list_settings_permitted(p_org uuid,p_entity text,p_settings jsonb)
returns boolean language sql stable security definer set search_path='' as $$
  select coalesce((
    select r.is_superuser or not exists (
      select 1 from public.field_permissions f where f.organization_id=m.organization_id and f.role_id=m.role_id
        and f.entity=case p_entity when 'companies' then 'company' else left(p_entity,-1) end and f.access='hidden'
        and (f.field=p_settings->>'sort'
          or (p_settings->>'sort'='full_name' and f.field in ('first_name','last_name'))
          or (p_settings->'filters' ? 'priority' and f.field='priority')
          or (p_settings->'filters' ? 'view' and f.field in ('status','status_id','archived_at','converted_at','deleted_at','is_converted','converted_contact_id','converted_company_id','converted_deal_id'))
          or (p_settings->'filters' ? 'size' and f.field='size_range')
          or (p_settings->'filters' ? 'type' and f.field='item_type')
          or (p_settings->'filters' ? 'status' and f.field='status'))
    )
    from public.organization_memberships m join public.organization_roles r on r.id=m.role_id and r.organization_id=m.organization_id
    where m.organization_id=p_org and m.user_id=(select auth.uid()) and m.status='active' and m.license_key='full'
  ),false) and private.workspace_list_settings_valid(p_entity,p_settings);
$$;
revoke all on function private.workspace_list_settings_permitted(uuid,text,jsonb) from public,anon,authenticated,service_role;

-- Preserve the unnamed slot and explicit operations while sharing validation.
create or replace function public.workspace_saved_list_view(p_org uuid,p_entity text,p_operation text,p_settings jsonb default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid:=(select auth.uid()); result jsonb;
begin
  if p_entity is null or p_entity not in ('leads','contacts','companies','products','deals') or actor is null
     or not exists(select 1 from public.organization_memberships where organization_id=p_org and user_id=actor and status='active' and license_key='full')
     or not coalesce(private.crm_allowed(p_org,p_entity,p_entity||'.read',false),false) then perform private.forbid(); end if;
  case p_operation
    when 'read' then
      select settings into result from private.workspace_saved_list_views where organization_id=p_org and user_id=actor and entity=p_entity;
      if not private.workspace_list_settings_permitted(p_org,p_entity,result) then return null; end if;
    when 'clear' then
      delete from private.workspace_saved_list_views where organization_id=p_org and user_id=actor and entity=p_entity;
    when 'save' then
      if not private.workspace_list_settings_permitted(p_org,p_entity,p_settings)
        then raise exception 'Invalid saved list settings' using errcode='22023'; end if;
      insert into private.workspace_saved_list_views(organization_id,user_id,entity,settings) values(p_org,actor,p_entity,p_settings)
        on conflict(organization_id,user_id,entity) do update set settings=excluded.settings;
      result:=p_settings;
    else raise exception 'Invalid operation' using errcode='22023';
  end case;
  return result;
end; $$;
revoke all on function public.workspace_saved_list_view(uuid,text,text,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.workspace_saved_list_view(uuid,text,text,jsonb) to authenticated;

create or replace function public.workspace_named_list_view(p_org uuid,p_entity text,p_operation text,p_id uuid default null,p_name text default null,p_settings jsonb default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid:=(select auth.uid()); selected_settings jsonb; rows jsonb; n text; available_slot int;
begin
  if p_entity is null or p_entity not in ('leads','contacts','companies','products','deals') or actor is null
     or not coalesce(private.crm_allowed(p_org,p_entity,p_entity||'.read',false),false) then perform private.forbid(); end if;
  perform 1 from public.organization_memberships where organization_id=p_org and user_id=actor and status='active' and license_key='full' for no key update;
  if not found then perform private.forbid(); end if;
  case p_operation
    when 'list' then
      select coalesce(jsonb_agg(jsonb_build_object('id',v.id,'name',v.name,
        'available',private.workspace_list_settings_permitted(p_org,p_entity,v.settings)) order by v.slot),'[]'::jsonb)
      into rows from private.workspace_named_list_views v where v.organization_id=p_org and v.user_id=actor and v.entity=p_entity;
      return jsonb_build_object('status','ok','rows',rows);
    when 'load' then
      select settings into selected_settings from private.workspace_named_list_views
        where organization_id=p_org and user_id=actor and entity=p_entity and id=p_id;
      if not found or not private.workspace_list_settings_permitted(p_org,p_entity,selected_settings) then return '{"status":"unavailable"}'::jsonb; end if;
      return jsonb_build_object('status','ok','view',selected_settings);
    when 'delete' then
      delete from private.workspace_named_list_views where organization_id=p_org and user_id=actor and entity=p_entity and id=p_id;
      return case when found then '{"status":"ok"}'::jsonb else '{"status":"unavailable"}'::jsonb end;
    when 'save' then
      if p_id is not null or not private.workspace_list_settings_permitted(p_org,p_entity,p_settings) then return '{"status":"unavailable"}'::jsonb; end if;
      if p_name is null or octet_length(p_name)>200 then return '{"status":"name"}'::jsonb; end if;
      n:=regexp_replace(btrim(normalize(p_name)), ' +',' ','g');
      if char_length(n) not between 1 and 40 or n !~ U&'^[[:alpha:]\0620-\063F\0641-\064A\066E-\06D3\06FA-\06FF][[:alpha:][:digit:]\0620-\063F\0641-\065F\0660-\0669\066E-\06D3\06FA-\06FF _-]*$'
        or n ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then return '{"status":"name"}'::jsonb; end if;
      if exists(select 1 from private.workspace_named_list_views where organization_id=p_org and user_id=actor and entity=p_entity and lower(name)=lower(n)) then return '{"status":"duplicate"}'::jsonb; end if;
      select min(s) into available_slot from generate_series(1,5) s where not exists(
        select 1 from private.workspace_named_list_views where organization_id=p_org and user_id=actor and entity=p_entity and slot=s);
      if available_slot is null then return '{"status":"limit"}'::jsonb; end if;
      insert into private.workspace_named_list_views(organization_id,user_id,entity,slot,name,settings)
        values(p_org,actor,p_entity,available_slot,n,p_settings);
      return '{"status":"ok"}'::jsonb;
    else perform private.forbid();
  end case;
  return '{"status":"unavailable"}'::jsonb;
end; $$;
revoke all on function public.workspace_named_list_view(uuid,text,text,uuid,text,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.workspace_named_list_view(uuid,text,text,uuid,text,jsonb) to authenticated;


create or replace function public.workspace_table_preference(
  p_org uuid, p_entity text, p_operation text, p_layout jsonb default null
) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  actor uuid := (select auth.uid());
  ids text[];
  result jsonb;
  allowed jsonb;
begin
  ids := case p_entity
    when 'leads' then array['contact','status_name','source_name','priority','score','estimated_value','owner_name','next_follow_up_at','created_at']
    when 'contacts' then array['company_name','email','phone','owner_name','created_at']
    when 'companies' then array['industry','segment','size_range','contacts_count','annual_revenue','owner_name']
    when 'products' then array['sku','item_type','unit_price','unit','tax_label','status']
    when 'deals' then array['stage_name','value','weighted','expected_close_date','contact_name','owner_name']
  end;
  if ids is null or actor is null
    or not exists (
      select 1 from public.organization_memberships m
      where m.organization_id = p_org and m.user_id = actor and m.status = 'active'
    )
    or not private.crm_allowed(p_org,p_entity,p_entity || '.read',false) then
    perform private.forbid();
  end if;

  if p_entity='deals' then
    if not exists(select 1 from public.organization_memberships m where m.organization_id=p_org and m.user_id=actor
      and m.status='active' and m.license_key='full') then perform private.forbid(); end if;
    select coalesce(jsonb_agg(v.alias),'[]'::jsonb) into allowed from (values
      ('stage_name','stage_id','status','pipeline_id'),('value','value','currency',null),
      ('weighted','value','probability','currency'),('expected_close_date','expected_close_date',null,null),
      ('contact_name','contact_id',null,null),('owner_name','owner_id',null,null)
    ) v(alias,f1,f2,f3)
    where private.workspace_field_visible(p_org,'deal',v.alias)
      and private.workspace_field_visible(p_org,'deal',v.f1)
      and (v.f2 is null or private.workspace_field_visible(p_org,'deal',v.f2))
      and (v.f3 is null or private.workspace_field_visible(p_org,'deal',v.f3))
      and (v.alias<>'contact_name' or (private.crm_allowed(p_org,'contacts','contacts.read',false)
        and private.workspace_field_visible(p_org,'contact','full_name') and private.workspace_field_visible(p_org,'contact','first_name')
        and private.workspace_field_visible(p_org,'contact','last_name')));
  else
    allowed:=to_jsonb(ids);
  end if;
  case p_operation
    when 'read' then
      select layout into result from private.workspace_table_preferences
      where organization_id = p_org and user_id = actor and entity = p_entity;
      if p_entity='deals' and result is not null then
        result:=jsonb_build_object('density',result->'density',
          'order',(select coalesce(jsonb_agg(value order by pos),'[]'::jsonb)
            from jsonb_array_elements(result->'order') with ordinality e(value,pos) where allowed @> jsonb_build_array(value)),
          'hidden',(select coalesce(jsonb_agg(value order by pos),'[]'::jsonb)
            from jsonb_array_elements(result->'hidden') with ordinality e(value,pos) where allowed @> jsonb_build_array(value)));
      end if;
    when 'clear' then
      delete from private.workspace_table_preferences
      where organization_id = p_org and user_id = actor and entity = p_entity;
    when 'save' then
      if p_layout is null or octet_length(p_layout::text) > 2048 or jsonb_typeof(p_layout) <> 'object' then
        raise exception 'Invalid table layout' using errcode = '22023';
      end if;
      if (p_layout - array['order','hidden','density']) <> '{}'::jsonb
        or not (p_layout ?& array['order','hidden','density'])
        or jsonb_typeof(p_layout->'order') <> 'array'
        or jsonb_typeof(p_layout->'hidden') <> 'array'
        or coalesce(p_layout->>'density','') not in ('compact','comfortable','spacious') then
        raise exception 'Invalid table layout' using errcode = '22023';
      end if;
      if jsonb_array_length(p_layout->'order') > cardinality(ids)
        or jsonb_array_length(p_layout->'hidden') > cardinality(ids)
        or not ((p_layout->'order') <@ allowed)
        or not ((p_layout->'hidden') <@ allowed)
        or (p_entity='deals' and ((select count(distinct value) from jsonb_array_elements(p_layout->'order'))<>jsonb_array_length(p_layout->'order')
          or (select count(distinct value) from jsonb_array_elements(p_layout->'hidden'))<>jsonb_array_length(p_layout->'hidden'))) then
        raise exception 'Invalid table columns' using errcode = '22023';
      end if;
      insert into private.workspace_table_preferences (organization_id,user_id,entity,layout)
      values (p_org, actor, p_entity, p_layout)
      on conflict (organization_id,user_id,entity) do update set layout = excluded.layout;
      result := p_layout;
    else
      raise exception 'Invalid operation' using errcode = '22023';
  end case;
  return coalesce(result,'null'::jsonb);
end;
$$;

revoke all on function public.workspace_table_preference(uuid,text,text,jsonb) from public, anon, authenticated;
grant execute on function public.workspace_table_preference(uuid,text,text,jsonb) to authenticated;
