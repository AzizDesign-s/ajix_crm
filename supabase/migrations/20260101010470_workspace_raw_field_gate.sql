-- Direct CRM table access is available only to active Full roles without hidden fields.
-- Restricted roles use the fixed projections and explicitly authorized field-safe mutations.
create function private.workspace_raw_crm_allowed(p_org uuid,p_entity text)
returns boolean language sql stable security definer set search_path='' as $$
  select case when p_entity not in ('lead','contact','company','deal','product') then false else
   coalesce((select (r.is_superuser or not exists(
     select 1 from public.field_permissions f where f.organization_id=p_org and f.role_id=r.id
       and f.entity=p_entity and f.access='hidden'))
     from public.organization_memberships m join public.organization_roles r on r.id=m.role_id and r.organization_id=m.organization_id
     where m.organization_id=p_org and m.user_id=(select auth.uid()) and m.status='active' and m.license_key='full'
       and private.org_access_level(p_org) in ('read','write')),false)
   or (not exists(select 1 from public.organization_memberships m where m.organization_id=p_org and m.user_id=(select auth.uid()) and m.status='active') and private.has_support_access(p_org,case p_entity when 'company' then 'companies' else p_entity||'s' end))
  end;
$$;
revoke all on function private.workspace_raw_crm_allowed(uuid,text) from public,anon,authenticated,service_role;
grant execute on function private.workspace_raw_crm_allowed(uuid,text) to authenticated;

do $$
declare v_table text; v_entity text;
begin
  for v_table,v_entity in select * from (values ('leads','lead'),('contacts','contact'),('companies','company'),('deals','deal'),('products','product')) x(t,e) loop
    execute format('grant select,insert,update on public.%I to authenticated',v_table);
    execute format('create policy %I on public.%I as restrictive for select to authenticated using(private.workspace_raw_crm_allowed(organization_id,%L))',
      v_table||'_raw_field_read_gate',v_table,v_entity);
  end loop;
end;
$$;

-- Narrow, authorized update for the existing CRM entities. This is not a general SQL/JSON mutation.
-- Workflow state, owner, relationship IDs, protected custom fields and audit columns cannot be patched here.
create function public.workspace_safe_field_update(p_org uuid,p_entity text,p_record uuid,p_patch jsonb)
returns uuid language plpgsql volatile security definer set search_path='' as $$
declare
  v_module text;
  v_allowed text[];
  v_role uuid; v_super boolean; v_owner uuid;
  v_fields text[];
  v_key text;
  v_sets text;
  v_id uuid;
begin
  if p_org is null or p_record is null or jsonb_typeof(p_patch) is distinct from 'object'
    or p_patch='{}'::jsonb or octet_length(p_patch::text)>12000
  then perform private.fail('Invalid record update.'); end if;
  case p_entity
    when 'lead' then v_module:='leads'; v_allowed:=array['first_name','last_name','email','phone','whatsapp','company_name','job_title','website','priority','score','estimated_value','description','next_follow_up_at','city','country'];
    when 'contact' then v_module:='contacts'; v_allowed:=array['first_name','last_name','email','phone','whatsapp','job_title','department','preferred_channel','do_not_contact'];
    when 'company' then v_module:='companies'; v_allowed:=array['name','legal_name','industry','website','email','phone','size_range','segment','annual_revenue','tax_registration_number','description'];
    when 'deal' then v_module:='deals'; v_allowed:=array['name','value','probability','expected_close_date','description'];
    when 'product' then v_module:='products'; v_allowed:=array['name','sku','description','unit_price','tax_rate','tax_category','unit','max_discount_percent'];
    else perform private.forbid();
  end case;
  if not private.crm_allowed(p_org,v_module,v_module||'.update',true) then perform private.forbid(); end if;
  select r.id,r.is_superuser into v_role,v_super from public.organization_memberships m
    join public.organization_roles r on r.id=m.role_id and r.organization_id=m.organization_id
    where m.organization_id=p_org and m.user_id=(select auth.uid()) and m.status='active' and m.license_key='full' for share of m,r;
  if not found then perform private.forbid(); end if;
  select array_agg(k order by k) into v_fields from jsonb_object_keys(p_patch) k;
  foreach v_key in array v_fields loop
    if not v_key=any(v_allowed) then perform private.fail('Field is not available in this update.'); end if;
    if not v_super and exists(select 1 from public.field_permissions f where f.organization_id=p_org and f.role_id=v_role and f.entity=p_entity and (f.field=v_key or (p_entity='contact' and v_key in ('phone','whatsapp') and f.field in ('phone','phones','phone_normalized','whatsapp')) or (p_entity in ('contact','lead') and v_key in ('first_name','last_name') and f.field in ('full_name','first_name','last_name'))) and f.access in ('hidden','read')) then
      perform private.forbid('Your role cannot change one or more of these fields.');
    end if;
    if jsonb_typeof(p_patch->v_key) not in ('string','number','boolean','null') then perform private.fail('Invalid field value.'); end if;
  end loop;
  -- Lock this exact record before checking owner scope.
  execute format('select id,owner_id from public.%I where organization_id=$1 and id=$2 and deleted_at is null for update',v_module)
    into v_id,v_owner using p_org,p_record;
  if v_id is null then perform private.forbid(); end if;
  if not private.crm_can(p_org,v_module,v_module||'.read',v_owner,false)
    or not private.crm_can(p_org,v_module,v_module||'.update',v_owner,true) then perform private.forbid(); end if;
  select string_agg(format('%I = patch.%I',k,k),',') into v_sets from unnest(v_fields) k;
  execute format('update public.%I as r set %s from jsonb_populate_record(null::public.%I,$1) patch where r.organization_id=$2 and r.id=$3 and r.deleted_at is null returning r.id',v_module,v_sets,v_module)
    into v_id using p_patch,p_org,p_record;
  if v_id is null then perform private.forbid(); end if;
  return v_id;
end; $$;
revoke all on function public.workspace_safe_field_update(uuid,text,uuid,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.workspace_safe_field_update(uuid,text,uuid,jsonb) to authenticated;


-- Self-owned record creation through a fixed field allowlist; normal defaults and existing
-- database validation remain authoritative. Restricted field values cannot be supplied.
create function public.workspace_safe_field_insert(p_org uuid,p_entity text,p_input jsonb)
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
  select string_agg(format('%I',k),',') into v_columns from unnest(v_fields) k;
  select string_agg(format('patch.%I',k),',') into v_values from unnest(v_fields) k;
  execute format('insert into public.%I(organization_id,owner_id,%s) select $2,$3,%s from jsonb_populate_record(null::public.%I,$1) patch returning id',v_module,v_columns,v_values,v_module)
    into v_id using p_input,p_org,v_actor;
  if v_id is null then perform private.forbid(); end if;
  return v_id;
end; $$;
revoke all on function public.workspace_safe_field_insert(uuid,text,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.workspace_safe_field_insert(uuid,text,jsonb) to authenticated;

