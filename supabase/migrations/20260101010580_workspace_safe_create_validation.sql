-- Validate required metadata choices in the field-safe creation path.
create or replace function public.workspace_safe_field_insert(p_org uuid,p_entity text,p_input jsonb)
returns uuid language plpgsql volatile security definer set search_path='' as $$
declare
  v_module text;
  v_allowed text[];
  v_role uuid; v_super boolean; v_actor uuid := (select auth.uid());
  v_fields text[];
  v_key text;
  v_columns text;
  v_values text;
  v_currency text;
  v_id uuid;
begin
  if p_org is null or jsonb_typeof(p_input) is distinct from 'object' or p_input='{}'::jsonb
    or octet_length(p_input::text)>12000 then perform private.fail('Invalid record creation.'); end if;
  case p_entity
    when 'lead' then v_module:='leads'; v_allowed:=array['first_name','last_name','email','phone','whatsapp','company_name','job_title','website','priority','score','estimated_value','description','next_follow_up_at','city','country','status_id','source_id','currency'];
    when 'contact' then v_module:='contacts'; v_allowed:=array['first_name','last_name','email','phone','whatsapp','job_title','department','preferred_channel','do_not_contact','company_id'];
    when 'company' then v_module:='companies'; v_allowed:=array['name','legal_name','industry','website','email','phone','size_range','segment','annual_revenue','tax_registration_number','description'];
    when 'deal' then v_module:='deals'; v_allowed:=array['name','value','probability','expected_close_date','description','pipeline_id','stage_id','contact_id','company_id','currency'];
    when 'product' then v_module:='products'; v_allowed:=array['name','sku','description','unit_price','tax_rate','tax_category','unit','max_discount_percent','currency','item_type','category_id'];
    else perform private.forbid();
  end case;
  if not private.crm_can(p_org,v_module,v_module||'.create',v_actor,true) then perform private.forbid(); end if;
  select r.id,r.is_superuser into v_role,v_super from public.organization_memberships m
    join public.organization_roles r on r.id=m.role_id and r.organization_id=m.organization_id
    where m.organization_id=p_org and m.user_id=v_actor and m.status='active' and m.license_key='full' for share of m,r;
  if not found then perform private.forbid(); end if;
  if v_module in ('leads','deals','products') and not p_input?'currency' then
    select currency into v_currency from public.organizations where id=p_org;
    p_input:=p_input||jsonb_build_object('currency',v_currency);
  end if;
  select array_agg(k order by k) into v_fields from jsonb_object_keys(p_input) k;
  foreach v_key in array v_fields loop
    if not v_key=any(v_allowed) then perform private.fail('Field is not available in this creation.'); end if;
    if not v_super and exists(select 1 from public.field_permissions f where f.organization_id=p_org and f.role_id=v_role and f.entity=p_entity and (f.field=v_key or (p_entity='contact' and v_key in ('phone','whatsapp') and f.field in ('phone','phones','phone_normalized','whatsapp')) or (p_entity in ('contact','lead') and v_key in ('first_name','last_name') and f.field in ('full_name','first_name','last_name'))) and f.access in ('hidden','read'))
    then perform private.forbid('Your role cannot set one or more of these fields.'); end if;
    if jsonb_typeof(p_input->v_key) not in ('string','number','boolean','null') then perform private.fail('Invalid field value.'); end if;
  end loop;
  if p_entity='lead' and not exists(select 1 from public.lead_statuses s where s.organization_id=p_org and s.id=private.try_uuid(p_input->>'status_id') and s.is_active and s.category<>'converted') then
    perform private.fail('Choose an active lead status.');
  end if;
  if p_entity='deal' and not exists(select 1 from public.pipelines p join public.pipeline_stages st on st.organization_id=p.organization_id and st.pipeline_id=p.id where p.organization_id=p_org and p.id=private.try_uuid(p_input->>'pipeline_id') and p.archived_at is null and st.id=private.try_uuid(p_input->>'stage_id') and st.kind='open') then
    perform private.fail('Choose an open stage in an active pipeline.');
  end if;
  select string_agg(format('%I',k),',') into v_columns from unnest(v_fields) k;
  select string_agg(format('patch.%I',k),',') into v_values from unnest(v_fields) k;
  execute format('insert into public.%I(organization_id,owner_id,%s) select $2,$3,%s from jsonb_populate_record(null::public.%I,$1) patch returning id',v_module,v_columns,v_values,v_module)
    into v_id using p_input,p_org,v_actor;
  if v_id is null then perform private.forbid(); end if;
  return v_id;
end; $$;
