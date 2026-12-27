-- Saved list views also keep the workspace choices people filter by: status, source, owner, pipeline, stage, category.
-- Selected customers and search text are still never stored. "me" is stored as such, so a shared view follows its reader.
create function private.workspace_list_choice_valid(p_entity text, p_key text, p_value text) returns boolean
language sql immutable set search_path='' as $$
  select coalesce(p_key=any(case p_entity
      when 'leads' then array['status','source','owner']
      when 'deals' then array['owner','pipeline','stage']
      when 'contacts' then array['owner']
      when 'companies' then array['owner']
      when 'products' then array['category']
      else array[]::text[] end)
    and (p_value ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
      or (p_key='owner' and (p_value='me' or (p_entity='leads' and p_value='unassigned')))),false);
$$;
revoke all on function private.workspace_list_choice_valid(text,text,text) from public, anon, authenticated;

create or replace function private.workspace_list_settings_valid(p_entity text,p_settings jsonb) returns boolean
language plpgsql immutable set search_path='' as $$
declare sorts text[]; allowed_filters jsonb; base jsonb; cols jsonb; k text;
begin
  case p_entity
    when 'leads' then
      sorts:=array['created_at','full_name','score','priority','next_follow_up_at'];
      allowed_filters:='{"view":["active","converted","archived","all"],"priority":["low","medium","high","urgent"]}';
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
  if p_settings is null or jsonb_typeof(p_settings)<>'object' or octet_length(p_settings::text)>3072 then return false; end if;
  base:=p_settings-array['rules','unit','columns','group'];
  if not (base ?& array['sort','direction','filters'])
    or base-array['sort','direction','filters']<>'{}'::jsonb
    or jsonb_typeof(base->'filters')<>'object'
    or jsonb_typeof(base->'sort') not in ('string','null')
    or jsonb_typeof(base->'direction') not in ('string','null')
    or (base->>'sort' is not null and not ((base->>'sort')=any(sorts)))
    or (base->>'direction' is not null and (base->>'sort' is null or base->>'direction' not in ('asc','desc')))
  then return false; end if;
  if p_settings ? 'rules' and private.workspace_list_rules_valid(p_settings->'rules') is not true then return false; end if;
  if p_settings ? 'unit' and (jsonb_typeof(p_settings->'unit')<>'string'
    or (p_settings->>'unit') !~ '^(team|department|branch):[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$') then return false; end if;
  if p_settings ? 'group' and (jsonb_typeof(p_settings->'group')<>'string' or (p_settings->>'group') !~ '^[a-z_]{1,32}$') then return false; end if;
  if p_settings ? 'columns' then
    cols:=p_settings->'columns';
    if jsonb_typeof(cols)<>'object' or cols-array['order','hidden','density']<>'{}'::jsonb
      or coalesce(cols->>'density','') not in ('compact','comfortable','spacious') then return false; end if;
    foreach k in array array['order','hidden'] loop
      if jsonb_typeof(cols->k) is distinct from 'array' or jsonb_array_length(cols->k)>16
        or exists(select 1 from jsonb_array_elements(cols->k) v where jsonb_typeof(v.value)<>'string' or (v.value#>>'{}') !~ '^[a-z_]{1,32}$')
        then return false; end if;
    end loop;
  end if;
  return not exists(select 1 from jsonb_each(base->'filters') f(key,value) where jsonb_typeof(f.value)<>'string'
    or not (coalesce((allowed_filters->f.key) @> jsonb_build_array(f.value),false)
      or private.workspace_list_choice_valid(p_entity,f.key,f.value#>>'{}')));
end; $$;

create or replace function private.workspace_list_settings_permitted(p_org uuid,p_entity text,p_settings jsonb) returns boolean
language sql stable security definer set search_path='' as $$
  select coalesce(private.workspace_list_settings_valid(p_entity,p_settings),false) and coalesce((
    select r.is_superuser or not exists (
      select 1 from public.field_permissions f where f.organization_id=m.organization_id and f.role_id=m.role_id
        and f.entity=case p_entity when 'companies' then 'company' else left(p_entity,-1) end and f.access='hidden'
        and (f.field=p_settings->>'sort'
          or (p_settings->>'sort'='full_name' and f.field in ('first_name','last_name'))
          or (p_settings->'filters' ? 'priority' and f.field='priority')
          or (p_settings->'filters' ? 'view' and f.field in ('status','status_id','archived_at','converted_at','deleted_at','is_converted','converted_contact_id','converted_company_id','converted_deal_id'))
          or (p_settings->'filters' ? 'size' and f.field='size_range')
          or (p_settings->'filters' ? 'type' and f.field='item_type')
          or (p_settings->'filters' ? 'status' and f.field in ('status','status_id'))
          or (p_settings->'filters' ? 'source' and f.field in ('source','source_id'))
          or (p_settings->'filters' ? 'owner' and f.field='owner_id')
          or (p_settings->'filters' ? 'pipeline' and f.field='pipeline_id')
          or (p_settings->'filters' ? 'stage' and f.field='stage_id')
          or (p_settings->'filters' ? 'category' and f.field='category_id')
          or (p_settings ? 'unit' and f.field='owner_id')
          or exists(select 1 from jsonb_path_query(p_settings,'$.rules.g[*].r[*][0]') q(name) where q.name#>>'{}'=f.field))
    )
    from public.organization_memberships m join public.organization_roles r on r.id=m.role_id and r.organization_id=m.organization_id
    where m.organization_id=p_org and m.user_id=(select auth.uid()) and m.status='active' and m.license_key='full'
  ),false);
$$;
