-- Atomic private account view rename and duplicate. All operations share the existing membership lock and field checks.
create or replace function public.workspace_named_list_view(p_org uuid,p_entity text,p_operation text,p_id uuid default null,p_name text default null,p_settings jsonb default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid:=(select auth.uid()); selected_settings jsonb; selected_name text; rows jsonb; n text; available_slot int;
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
    when 'save','rename','duplicate' then
      if p_operation='save' then
        if p_id is not null or not coalesce(private.workspace_list_settings_permitted(p_org,p_entity,p_settings),false)
          then return '{"status":"unavailable"}'::jsonb; end if;
        selected_settings:=p_settings;
      else
        -- No caller-supplied settings are copied: reauthorize the actual private saved source at execution.
        if p_id is null or p_settings is null or octet_length(p_settings::text)>256
          or jsonb_typeof(p_settings)<>'object' or not (p_settings ? 'expectedName')
          or p_settings-array['expectedName']<>'{}'::jsonb
          or jsonb_typeof(p_settings->'expectedName')<>'string'
          then return '{"status":"unavailable"}'::jsonb; end if;
        select v.name,v.settings into selected_name,selected_settings
          from private.workspace_named_list_views v
          where v.organization_id=p_org and v.user_id=actor and v.entity=p_entity and v.id=p_id;
        if not found or not coalesce(private.workspace_list_settings_permitted(p_org,p_entity,selected_settings),false)
          then return '{"status":"unavailable"}'::jsonb; end if;
        if selected_name is distinct from p_settings->>'expectedName' then return '{"status":"conflict"}'::jsonb; end if;
      end if;
      if p_name is null or octet_length(p_name)>200 then return '{"status":"name"}'::jsonb; end if;
      n:=regexp_replace(btrim(normalize(p_name)), ' +',' ','g');
      if char_length(n) not between 1 and 40 or n !~ U&'^[[:alpha:]\0620-\063F\0641-\064A\066E-\06D3\06FA-\06FF][[:alpha:][:digit:]\0620-\063F\0641-\065F\0660-\0669\066E-\06D3\06FA-\06FF _-]*$'
        or n ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then return '{"status":"name"}'::jsonb; end if;
      if exists(select 1 from private.workspace_named_list_views where organization_id=p_org and user_id=actor and entity=p_entity and lower(name)=lower(n) and (p_operation<>'rename' or id<>p_id)) then return '{"status":"duplicate"}'::jsonb; end if;
      if p_operation='rename' then
        update private.workspace_named_list_views set name=n
          where organization_id=p_org and user_id=actor and entity=p_entity and id=p_id;
        return case when found then '{"status":"ok"}'::jsonb else '{"status":"unavailable"}'::jsonb end;
      end if;
      select min(s) into available_slot from generate_series(1,5) s where not exists(
        select 1 from private.workspace_named_list_views where organization_id=p_org and user_id=actor and entity=p_entity and slot=s);
      if available_slot is null then return '{"status":"limit"}'::jsonb; end if;
      insert into private.workspace_named_list_views(organization_id,user_id,entity,slot,name,settings)
        values(p_org,actor,p_entity,available_slot,n,selected_settings);
      return '{"status":"ok"}'::jsonb;
    else perform private.forbid();
  end case;
  return '{"status":"unavailable"}'::jsonb;
end; $$;
revoke all on function public.workspace_named_list_view(uuid,text,text,uuid,text,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.workspace_named_list_view(uuid,text,text,uuid,text,jsonb) to authenticated;
