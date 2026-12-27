-- Fixed read-only custom fields for Contact/Company profiles, including field-restricted profiles.
create function private.workspace_custom_projection_value(p_kind text,p_value jsonb,p_options jsonb)
returns jsonb language plpgsql immutable set search_path='' as $$
declare v_text text; v_date date;
begin
  if p_value is null or p_value='null'::jsonb or octet_length(p_value::text)>10000 then return null; end if;
  if p_kind='boolean' then
    return case when jsonb_typeof(p_value)='boolean' then p_value end;
  elsif p_kind in ('number','currency') then
    if jsonb_typeof(p_value)<>'number' or abs((p_value#>>'{}')::numeric)>1000000000000 then return null; end if;
    return p_value;
  elsif p_kind='multiselect' then
    if jsonb_typeof(p_value)<>'array' or jsonb_typeof(p_options) is distinct from 'array' then return null; end if;
    if jsonb_array_length(p_value) not between 1 and 30 or exists(select 1 from jsonb_array_elements(p_value) e
      where jsonb_typeof(e)<>'string' or char_length(e#>>'{}') not between 1 and 500 or not p_options @> jsonb_build_array(e))
    then return null; end if;
    return p_value;
  end if;
  if jsonb_typeof(p_value)<>'string' then return null; end if;
  v_text:=p_value#>>'{}';
  if char_length(btrim(v_text)) not between 1 and 2000 then return null; end if;
  case p_kind
    when 'text' then null;
    when 'textarea' then null;
    when 'select' then
      if jsonb_typeof(p_options) is distinct from 'array' or not p_options @> jsonb_build_array(p_value) then return null; end if;
    when 'email' then
      if char_length(v_text)>254 or v_text !~ '^[^@[:space:]]+@[^@[:space:]]+[.][^@[:space:]]+$' then return null; end if;
    when 'phone' then
      if v_text !~ '^[+]?[0-9 ()-]{7,30}$' or coalesce(char_length(private.normalize_phone(v_text)),0) not between 7 and 15 then return null; end if;
    when 'url' then
      if v_text !~* '^https?://[^[:space:]]+$' then return null; end if;
    when 'date' then
      if v_text !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then return null; end if;
      begin
        v_date:=make_date(substring(v_text,1,4)::int,substring(v_text,6,2)::int,substring(v_text,9,2)::int);
      exception when datetime_field_overflow then return null; end;
    else return null;
  end case;
  return p_value;
end; $$;
revoke all on function private.workspace_custom_projection_value(text,jsonb,jsonb) from public,anon,authenticated,service_role;

create function public.workspace_profile_custom_fields(p_org uuid,p_entity text,p_id uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v_role uuid; v_super boolean; v_owner uuid; v_module text; raw jsonb; v_rows jsonb;
begin
  if p_entity is null or p_entity not in ('contact','company') or p_id is null then return null; end if;
  select r.id,r.is_superuser into v_role,v_super from public.organization_memberships m join public.organization_roles r
    on r.id=m.role_id and r.organization_id=m.organization_id
    where m.organization_id=p_org and m.user_id=(select auth.uid()) and m.status='active' and m.license_key='full';
  if not found then return null; end if;
  if p_entity='contact' then
    v_module:='contacts';
    select owner_id,custom_fields into v_owner,raw from public.contacts where organization_id=p_org and id=p_id and deleted_at is null;
  else
    v_module:='companies';
    select owner_id,custom_fields into v_owner,raw from public.companies where organization_id=p_org and id=p_id and deleted_at is null;
  end if;
  if not found or not private.crm_can(p_org,v_module,v_module||'.read',v_owner,false) then return null; end if;
  if jsonb_typeof(raw) is distinct from 'object' then return '[]'::jsonb; end if;
  if not v_super and exists(select 1 from public.field_permissions f where f.organization_id=p_org and f.role_id=v_role
    and f.entity=p_entity and f.access='hidden' and f.field in ('custom_fields','id')) then return null; end if;
  select coalesce(jsonb_agg(jsonb_build_object('key',s.key,'label',s.label,'labelAr',s.label_ar,'kind',s.field_type,'value',s.val)
      order by s.sort_order,s.key),'[]'::jsonb) into v_rows
  from (
    select d.key,d.label,d.label_ar,d.field_type,d.sort_order,projected.val
    from public.custom_field_definitions d
    cross join lateral (select private.workspace_custom_projection_value(d.field_type,raw->d.key,d.options) val) projected
    where d.organization_id=p_org and d.entity=p_entity and d.is_active and projected.val is not null
      and char_length(btrim(d.label)) between 1 and 200 and (d.label_ar is null or char_length(d.label_ar)<=200)
      and (v_super or not exists(select 1 from public.field_permissions f where f.organization_id=p_org and f.role_id=v_role
        and f.entity=p_entity and f.access='hidden' and f.field in (d.key,'custom_fields.'||d.key,'custom_field.'||d.key)))
    order by d.sort_order,d.key limit 41
  ) s;
  return v_rows;
end; $$;
revoke all on function public.workspace_profile_custom_fields(uuid,text,uuid) from public,anon,authenticated,service_role;
grant execute on function public.workspace_profile_custom_fields(uuid,text,uuid) to authenticated;

