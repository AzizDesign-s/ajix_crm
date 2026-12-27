-- Scalar custom fields use the established permission and type projection without new raw JSON grants.
create function private.workspace_profile_scalar_options_valid(p_options jsonb)
returns boolean language plpgsql immutable set search_path='' as $$
begin
  if jsonb_typeof(p_options) is distinct from 'array' then return false; end if;
  return jsonb_array_length(p_options) between 1 and 100
    and not exists(select 1 from jsonb_array_elements(p_options) x
      where jsonb_typeof(x)<>'string' or char_length(x#>>'{}') not between 1 and 500 or btrim(x#>>'{}')<>(x#>>'{}') or btrim(x#>>'{}')='')
    and (select count(distinct x) from jsonb_array_elements(p_options) x)=jsonb_array_length(p_options);
end; $$;
revoke all on function private.workspace_profile_scalar_options_valid(jsonb) from public,anon,authenticated,service_role;

create function public.workspace_profile_custom_scalar_editor(p_org uuid,p_entity text,p_id uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v_module text; v_owner uuid; v_record jsonb; v_revision timestamptz; v_rows jsonb;
begin
  if p_entity is null or p_entity not in ('contact','company') or not private.module_enabled(p_org,'customization') then return null; end if;
  if p_entity='contact' then
    v_module:='contacts';
    select owner_id,custom_fields,updated_at into v_owner,v_record,v_revision from public.contacts where organization_id=p_org and id=p_id and deleted_at is null;
  else
    v_module:='companies';
    select owner_id,custom_fields,updated_at into v_owner,v_record,v_revision from public.companies where organization_id=p_org and id=p_id and deleted_at is null;
  end if;
  if not found or jsonb_typeof(v_record) is distinct from 'object' or not private.crm_can(p_org,v_module,v_module||'.read',v_owner,false)
    or not private.crm_can(p_org,v_module,v_module||'.update',v_owner,true) then return null; end if;
  select coalesce(jsonb_agg(jsonb_build_object('key',x.key,'label',x.label,'labelAr',x.label_ar,'required',x.is_required,'value',x.value,'kind',x.field_type,'options',x.options,'revision',v_revision)
     order by x.sort_order,x.key),'[]'::jsonb) into v_rows from (
    select d.key,d.label,d.label_ar,d.sort_order,d.is_required,d.field_type,v_record->>d.key value,
      case when d.field_type='select' then d.options else '[]'::jsonb end options from public.custom_field_definitions d
    where d.organization_id=p_org and d.entity=p_entity and d.is_active and d.field_type in ('text','textarea','number','currency','date','boolean','select','email','phone','url')
      and (d.field_type<>'select' or private.workspace_profile_scalar_options_valid(d.options))
      and char_length(btrim(d.label)) between 1 and 200 and (d.label_ar is null or char_length(d.label_ar)<=200)
      and (not (v_record ? d.key) or jsonb_typeof(v_record->d.key)='null'
        or (char_length(v_record->>d.key)<=2000 and private.workspace_custom_projection_value(d.field_type,v_record->d.key,d.options) is not null))
      and private.workspace_profile_custom_key_allowed(p_org,p_entity,d.key)
    order by d.sort_order,d.key limit 40
  ) x;
  return v_rows;
end; $$;
revoke all on function public.workspace_profile_custom_scalar_editor(uuid,text,uuid) from public,anon,authenticated,service_role;
grant execute on function public.workspace_profile_custom_scalar_editor(uuid,text,uuid) to authenticated;

create function public.update_workspace_profile_custom_scalar(p_org uuid,p_entity text,p_id uuid,p_key text,p_kind text,p_revision timestamptz,p_previous text,p_value text)
returns text language plpgsql security definer set search_path='' as $$
declare v_module text; v_owner uuid; v_record jsonb; v_revision timestamptz; v_new jsonb; v_typed jsonb; d public.custom_field_definitions%rowtype;
begin
  if p_entity is null or p_entity not in ('contact','company') or p_key is null or p_key !~ '^[a-z][a-z0-9_]{0,40}$'
     or p_revision is null or not isfinite(p_revision) or coalesce(char_length(p_previous),0)>2000 or coalesce(char_length(p_value),0)>2000
     or not private.module_enabled(p_org,'customization') or not private.workspace_profile_custom_key_allowed(p_org,p_entity,p_key)
    then perform private.forbid(); end if;
  if p_entity='contact' then
    v_module:='contacts';
    select owner_id,custom_fields,updated_at into v_owner,v_record,v_revision from public.contacts where organization_id=p_org and id=p_id and deleted_at is null for update;
  else
    v_module:='companies';
    select owner_id,custom_fields,updated_at into v_owner,v_record,v_revision from public.companies where organization_id=p_org and id=p_id and deleted_at is null for update;
  end if;
  if not found or jsonb_typeof(v_record) is distinct from 'object'
    or not private.crm_can(p_org,v_module,v_module||'.read',v_owner,false)
    or not private.crm_can(p_org,v_module,v_module||'.update',v_owner,true)
    or not private.workspace_profile_custom_key_allowed(p_org,p_entity,p_key) then perform private.forbid(); end if;
  select * into d from public.custom_field_definitions where organization_id=p_org and entity=p_entity and key=p_key
    and is_active and field_type in ('text','textarea','number','currency','date','boolean','select','email','phone','url') for share;
  if not found then perform private.forbid(); end if;
  if v_revision is distinct from p_revision or d.field_type is distinct from p_kind
    or v_record->>p_key is distinct from p_previous then return 'conflict'; end if;
  if d.field_type='select' and not private.workspace_profile_scalar_options_valid(d.options) then return 'invalid'; end if;
  if v_record ? p_key and v_record->p_key <> 'null'::jsonb
    and private.workspace_custom_projection_value(d.field_type,v_record->p_key,d.options) is null then return 'invalid'; end if;
  p_value:=nullif(btrim(p_value,E' \t\r\n'),'');
  if d.is_required and p_value is null then return 'required'; end if;
  if p_value is not null then
    case
      when d.field_type='boolean' then
        if p_value not in ('true','false') then return 'invalid'; end if;
        v_typed:=to_jsonb(p_value::boolean);
      when d.field_type in ('number','currency') then
        if p_value !~ '^[+-]?([0-9]{1,25}([.][0-9]{1,20})?|[.][0-9]{1,20})$' then return 'invalid'; end if;
        v_typed:=to_jsonb(p_value::numeric);
      when d.field_type='email' then v_typed:=to_jsonb(lower(p_value));
      else v_typed:=to_jsonb(p_value);
    end case;
    if private.workspace_custom_projection_value(d.field_type,v_typed,d.options) is null then return 'invalid'; end if;
  end if;
  v_new:=case when p_value is null then v_record-p_key else jsonb_set(v_record,array[p_key],v_typed,true) end;
  if v_new=v_record then return 'unchanged'; end if;
  if octet_length(v_new::text)>50000 then return 'invalid'; end if;
  if p_entity='contact' then update public.contacts set custom_fields=v_new where organization_id=p_org and id=p_id;
  else update public.companies set custom_fields=v_new where organization_id=p_org and id=p_id; end if;
  perform private.log_audit('organization',p_org,'record.custom_scalar_updated',p_entity,p_id,null,jsonb_build_object('field_key',p_key));
  return 'saved';
end; $$;
revoke all on function public.update_workspace_profile_custom_scalar(uuid,text,uuid,text,text,timestamptz,text,text) from public,anon,authenticated,service_role;
grant execute on function public.update_workspace_profile_custom_scalar(uuid,text,uuid,text,text,timestamptz,text,text) to authenticated;
