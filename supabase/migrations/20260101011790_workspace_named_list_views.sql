-- Private named workspace presets, separate from browser and unnamed account preferences.
create table private.workspace_named_list_views (
  organization_id uuid not null references public.organizations(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  entity text not null check (entity in ('leads','contacts','companies','products')),
  slot int not null check (slot between 1 and 5),
  id uuid not null unique default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 40),
  settings jsonb not null check (jsonb_typeof(settings)='object' and octet_length(settings::text)<=512),
  primary key (organization_id,user_id,entity,slot)
);
create unique index workspace_named_list_views_name_idx on private.workspace_named_list_views(organization_id,user_id,entity,lower(name));
alter table private.workspace_named_list_views enable row level security;
revoke all on private.workspace_named_list_views from public,anon,authenticated,service_role;

-- Shared structural allowlist for the existing single account preset and the named variants.
create function private.workspace_list_settings_valid(p_entity text,p_settings jsonb)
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

create function private.workspace_list_settings_permitted(p_org uuid,p_entity text,p_settings jsonb)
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
  if p_entity is null or p_entity not in ('leads','contacts','companies','products') or actor is null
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

create function public.workspace_named_list_view(p_org uuid,p_entity text,p_operation text,p_id uuid default null,p_name text default null,p_settings jsonb default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid:=(select auth.uid()); selected_settings jsonb; rows jsonb; n text; available_slot int;
begin
  if p_entity is null or p_entity not in ('leads','contacts','companies','products') or actor is null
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

