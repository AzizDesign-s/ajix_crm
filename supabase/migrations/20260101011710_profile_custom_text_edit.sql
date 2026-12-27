-- Exact supported text edits; existing Contacts/Companies custom-field JSON cannot be updated directly.
do $$
declare t text; cols text;
begin
  foreach t in array array['contacts','companies'] loop
    execute format('revoke update on public.%I from public,anon,authenticated',t);
    execute format('revoke update(custom_fields) on public.%I from public,anon,authenticated',t);
    select string_agg(format('%I',a.attname),',' order by a.attnum) into cols
      from pg_attribute a where a.attrelid=to_regclass('public.'||t) and a.attnum>0 and not a.attisdropped
        and a.attgenerated='' and a.attname<>'custom_fields';
    execute format('grant update(%s) on public.%I to authenticated',cols,t);
  end loop;
end; $$;

create function private.workspace_profile_custom_key_allowed(p_org uuid,p_entity text,p_key text)
returns boolean language sql stable security definer set search_path='' as $$
  select coalesce((
    select r.is_superuser or not exists(
      select 1 from public.field_permissions f where f.organization_id=m.organization_id and f.role_id=m.role_id
        and f.entity=p_entity and f.access in ('hidden','read')
        and f.field in ('id','custom_fields',p_key,'custom_fields.'||p_key,'custom_field.'||p_key)
    )
    from public.organization_memberships m join public.organization_roles r on r.organization_id=m.organization_id and r.id=m.role_id
    where m.organization_id=p_org and m.user_id=(select auth.uid()) and m.status='active' and m.license_key='full'
  ),false);
$$;
revoke all on function private.workspace_profile_custom_key_allowed(uuid,text,text) from public,anon,authenticated,service_role;

-- Accepted create-time data must match existing definitions; this does not demand form-only required values
-- from system workflows such as conversion that create a record without custom inputs.
create function private.guard_profile_custom_insert()
returns trigger language plpgsql security definer set search_path='' as $$
declare v_entity text:=tg_argv[0]; k text; v jsonb; d public.custom_field_definitions%rowtype;
begin
  if new.custom_fields='{}'::jsonb then return new; end if;
  if (select auth.uid()) is null and coalesce((select auth.jwt())->>'role','')=''
    and coalesce(current_setting('role',true),'') not in ('authenticated','anon','service_role')
    and session_user in ('postgres','supabase_admin') then return new; end if;
  if current_setting('role',true)='service_role' and (select auth.jwt())->>'role'='service_role' then return new; end if;
  if not private.module_enabled(new.organization_id,'customization') or jsonb_typeof(new.custom_fields) is distinct from 'object'
    or octet_length(new.custom_fields::text)>50000 then perform private.forbid(); end if;
  for k,v in select key,value from jsonb_each(new.custom_fields) loop
    select * into d from public.custom_field_definitions where organization_id=new.organization_id and entity=v_entity and key=k and is_active;
    if not found or not private.workspace_profile_custom_key_allowed(new.organization_id,v_entity,k)
      or private.workspace_custom_projection_value(d.field_type,v,d.options) is null then perform private.forbid(); end if;
  end loop;
  return new;
end; $$;
revoke all on function private.guard_profile_custom_insert() from public,anon,authenticated,service_role;
create trigger zz_contacts_custom_insert before insert on public.contacts for each row execute function private.guard_profile_custom_insert('contact');
create trigger zz_companies_custom_insert before insert on public.companies for each row execute function private.guard_profile_custom_insert('company');

create function public.workspace_profile_custom_text_editor(p_org uuid,p_entity text,p_id uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v_module text; v_owner uuid; v_record jsonb; v_rows jsonb;
begin
  if p_entity is null or p_entity not in ('contact','company') or not private.module_enabled(p_org,'customization') then return null; end if;
  if p_entity='contact' then
    v_module:='contacts';
    select owner_id,custom_fields into v_owner,v_record from public.contacts where organization_id=p_org and id=p_id and deleted_at is null;
  else
    v_module:='companies';
    select owner_id,custom_fields into v_owner,v_record from public.companies where organization_id=p_org and id=p_id and deleted_at is null;
  end if;
  if not found or jsonb_typeof(v_record) is distinct from 'object' or not private.crm_can(p_org,v_module,v_module||'.read',v_owner,false)
    or not private.crm_can(p_org,v_module,v_module||'.update',v_owner,true) then return null; end if;
  select coalesce(jsonb_agg(jsonb_build_object('key',x.key,'label',x.label,'labelAr',x.label_ar,'required',x.is_required,'value',x.value)
     order by x.sort_order,x.key),'[]'::jsonb) into v_rows from (
    select d.key,d.label,d.label_ar,d.sort_order,d.is_required,v_record->>d.key value from public.custom_field_definitions d
    where d.organization_id=p_org and d.entity=p_entity and d.is_active and d.field_type='text'
      and char_length(btrim(d.label)) between 1 and 200 and (d.label_ar is null or char_length(d.label_ar)<=200)
      and (not (v_record ? d.key) or jsonb_typeof(v_record->d.key)='null'
        or (jsonb_typeof(v_record->d.key)='string' and char_length(v_record->>d.key)<=2000))
      and private.workspace_profile_custom_key_allowed(p_org,p_entity,d.key)
    order by d.sort_order,d.key limit 40
  ) x;
  return v_rows;
end; $$;
revoke all on function public.workspace_profile_custom_text_editor(uuid,text,uuid) from public,anon,authenticated,service_role;
grant execute on function public.workspace_profile_custom_text_editor(uuid,text,uuid) to authenticated;

create function public.update_workspace_profile_custom_text(p_org uuid,p_entity text,p_id uuid,p_key text,p_previous text,p_value text)
returns text language plpgsql security definer set search_path='' as $$
declare v_module text; v_owner uuid; v_record jsonb; v_new jsonb; d public.custom_field_definitions%rowtype;
begin
  if p_entity is null or p_entity not in ('contact','company') or p_key is null or p_key !~ '^[a-z][a-z0-9_]{0,40}$'
     or coalesce(char_length(p_previous),0)>2000 or coalesce(char_length(p_value),0)>2000
     or not private.module_enabled(p_org,'customization') or not private.workspace_profile_custom_key_allowed(p_org,p_entity,p_key)
    then perform private.forbid(); end if;
  if p_entity='contact' then
    v_module:='contacts';
    select owner_id,custom_fields into v_owner,v_record from public.contacts where organization_id=p_org and id=p_id and deleted_at is null for update;
  else
    v_module:='companies';
    select owner_id,custom_fields into v_owner,v_record from public.companies where organization_id=p_org and id=p_id and deleted_at is null for update;
  end if;
  if not found or jsonb_typeof(v_record) is distinct from 'object'
    or not private.crm_can(p_org,v_module,v_module||'.read',v_owner,false)
    or not private.crm_can(p_org,v_module,v_module||'.update',v_owner,true)
    or not private.workspace_profile_custom_key_allowed(p_org,p_entity,p_key) then perform private.forbid(); end if;
  select * into d from public.custom_field_definitions where organization_id=p_org and entity=p_entity and key=p_key
    and is_active and field_type='text' for share;
  if not found then perform private.forbid(); end if;
  if v_record ? p_key and jsonb_typeof(v_record->p_key) not in ('string','null') then perform private.forbid(); end if;
  if v_record->>p_key is distinct from p_previous then return 'conflict'; end if;
  p_value:=nullif(btrim(p_value),'');
  if d.is_required and p_value is null then return 'required'; end if;
  if p_value is not null and private.workspace_custom_projection_value('text',to_jsonb(p_value),d.options) is null then return 'invalid'; end if;
  v_new:=case when p_value is null then v_record-p_key else jsonb_set(v_record,array[p_key],to_jsonb(p_value),true) end;
  if v_new=v_record then return 'unchanged'; end if;
  if octet_length(v_new::text)>50000 then return 'invalid'; end if;
  if p_entity='contact' then update public.contacts set custom_fields=v_new where organization_id=p_org and id=p_id;
  else update public.companies set custom_fields=v_new where organization_id=p_org and id=p_id; end if;
  perform private.log_audit('organization',p_org,'record.custom_text_updated',p_entity,p_id,null,jsonb_build_object('field_key',p_key));
  return 'saved';
end; $$;
revoke all on function public.update_workspace_profile_custom_text(uuid,text,uuid,text,text,text) from public,anon,authenticated,service_role;
grant execute on function public.update_workspace_profile_custom_text(uuid,text,uuid,text,text,text) to authenticated;

