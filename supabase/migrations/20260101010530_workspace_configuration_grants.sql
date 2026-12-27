-- Only the fields consumed by Workspace Settings; not raw organization metadata.
grant select (id,name,industry,contact_name,contact_email,contact_phone,website,city,address,
  tax_registration_number,timezone,currency,default_locale,branding,owner_user_id)
  on public.organizations to authenticated;
grant insert (organization_id,key,name,name_ar,category,color,sort_order),update(name,name_ar,is_active)
  on public.lead_statuses to authenticated;
grant insert (organization_id,key,name,sort_order),update(name,name_ar,is_active)
  on public.lead_sources to authenticated;
grant select (pipeline_id) on public.pipeline_stages to authenticated;
grant insert (organization_id,pipeline_id,name,kind,probability,sort_order,color,required_fields),
  update(name,kind,probability,required_fields,sort_order) on public.pipeline_stages to authenticated;
grant insert (organization_id,entity,key,label,label_ar,field_type,options,is_required),
  update(is_active) on public.custom_field_definitions to authenticated;
grant insert (organization_id,name,color) on public.tags to authenticated;
grant insert (organization_id,name) on public.product_categories to authenticated;

-- Read a projection rather than allowing direct SELECT of arbitrary JSON keys.
create function public.workspace_read_configuration(p_org uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare result jsonb;
begin
  if (select auth.uid()) is null or not private.crm_allowed(p_org,'settings','settings.manage',false)
    then perform private.forbid(); end if;
  select jsonb_build_object(
    'fiscal_year_start_month',s.fiscal_year_start_month,'date_format',s.date_format,
    'tax_settings',jsonb_build_object('vat_enabled',s.tax_settings->'vat_enabled','default_rate',s.tax_settings->'default_rate','tax_label',s.tax_settings->'tax_label'),
    'quotation_settings',jsonb_build_object('approval_required',s.quotation_settings->'approval_required','validity_days',s.quotation_settings->'validity_days','prefix',s.quotation_settings->'prefix','default_terms',s.quotation_settings->'default_terms'),
    'business_hours',jsonb_build_object('start',s.business_hours->'start','end',s.business_hours->'end'))
  into result from public.organization_settings s where s.organization_id=p_org;
  return result;
end;
$$;

create function public.workspace_save_configuration(
  p_org uuid,p_fiscal_month integer,p_date_format text,p_vat_enabled boolean,p_default_rate numeric,
  p_tax_label text,p_approval_required boolean,p_validity_days integer,p_prefix text,p_default_terms text,
  p_business_start text,p_business_end text
) returns void language plpgsql security definer set search_path='' as $$
begin
  if (select auth.uid()) is null or not private.crm_allowed(p_org,'settings','settings.manage',true)
    then perform private.forbid(); end if;
  if (p_fiscal_month between 1 and 12 and p_date_format in ('dd/MM/yyyy','MM/dd/yyyy','yyyy-MM-dd')
      and p_vat_enabled is not null and p_default_rate between 0 and 100
      and char_length(btrim(p_tax_label)) between 1 and 20 and p_approval_required is not null
      and p_validity_days between 1 and 365 and p_prefix ~ '^[A-Z0-9-]{1,10}$'
      and char_length(coalesce(p_default_terms,''))<=10000
      and p_business_start ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
      and p_business_end ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$') is not true
    then raise exception 'Invalid workspace configuration' using errcode='22023'; end if;
  update public.organization_settings s set fiscal_year_start_month=p_fiscal_month,date_format=p_date_format,
    tax_settings=s.tax_settings||jsonb_build_object('vat_enabled',p_vat_enabled,'default_rate',p_default_rate,'tax_label',btrim(p_tax_label)),
    quotation_settings=s.quotation_settings||jsonb_build_object('approval_required',p_approval_required,'validity_days',p_validity_days,'prefix',p_prefix,'default_terms',coalesce(p_default_terms,'')),
    business_hours=s.business_hours||jsonb_build_object('start',p_business_start,'end',p_business_end),updated_by=(select auth.uid())
    where s.organization_id=p_org;
  if not found then perform private.forbid(); end if;
end;
$$;

-- Preserve the application invariant even when settings.manage callers use Data API.
create function private.require_active_system_lead_status()
returns trigger language plpgsql set search_path='' as $$
begin
  if old.is_system and old.is_active and not new.is_active then
    raise exception 'System statuses cannot be disabled' using errcode='23514';
  end if;
  return new;
end;
$$;
create trigger require_active_system_lead_status before update of is_active on public.lead_statuses
  for each row execute function private.require_active_system_lead_status();

-- Two multi-write pipeline workflows must succeed entirely or not at all.
create function public.workspace_create_pipeline(p_org uuid,p_name text)
returns uuid language plpgsql security definer set search_path='' as $$
declare v_id uuid;
begin
  if (select auth.uid()) is null or not private.crm_allowed(p_org,'pipelines','pipelines.manage',true)
    then perform private.forbid(); end if;
  if (char_length(btrim(p_name)) between 1 and 80) is not true
    then raise exception 'Invalid pipeline name' using errcode='22023'; end if;
  insert into public.pipelines(organization_id,name,created_by) values(p_org,btrim(p_name),(select auth.uid())) returning id into v_id;
  insert into public.pipeline_stages(organization_id,pipeline_id,name,kind,probability,sort_order,color) values
    (p_org,v_id,'New','open',10,1,'indigo'),(p_org,v_id,'Won','won',100,90,'green'),(p_org,v_id,'Lost','lost',0,99,'red');
  return v_id;
end;
$$;

create function public.workspace_set_default_pipeline(p_org uuid,p_pipeline uuid)
returns void language plpgsql security definer set search_path='' as $$
begin
  if (select auth.uid()) is null or not private.crm_allowed(p_org,'pipelines','pipelines.manage',true)
    then perform private.forbid(); end if;
  perform 1 from public.organizations where id=p_org for update;
  perform 1 from public.pipelines where id=p_pipeline and organization_id=p_org and archived_at is null for update;
  if not found then perform private.forbid(); end if;
  update public.pipelines set is_default=false where organization_id=p_org and is_default and id<>p_pipeline;
  update public.pipelines set is_default=true where organization_id=p_org and id=p_pipeline and not is_default;
end;
$$;

create function public.workspace_delete_pipeline_stage(p_org uuid,p_stage uuid)
returns void language plpgsql security definer set search_path='' as $$
begin
  if (select auth.uid()) is null or not private.crm_allowed(p_org,'pipelines','pipelines.manage',true)
    then perform private.forbid(); end if;
  delete from public.pipeline_stages where id=p_stage and organization_id=p_org and kind='open';
  if not found then perform private.forbid(); end if;
exception when foreign_key_violation then
  raise exception 'Move the deals out of this stage before deleting it.' using errcode='23503';
end;
$$;

create function public.workspace_delete_tag(p_org uuid,p_tag uuid)
returns void language plpgsql security definer set search_path='' as $$
begin
  if (select auth.uid()) is null or not private.crm_allowed(p_org,'customization','customization.manage',true)
    then perform private.forbid(); end if;
  delete from public.tags where id=p_tag and organization_id=p_org;
  if not found then perform private.forbid(); end if;
end;
$$;

revoke all on function public.workspace_read_configuration(uuid),
  public.workspace_save_configuration(uuid,integer,text,boolean,numeric,text,boolean,integer,text,text,text,text),
  public.workspace_create_pipeline(uuid,text),public.workspace_set_default_pipeline(uuid,uuid),
  public.workspace_delete_pipeline_stage(uuid,uuid),public.workspace_delete_tag(uuid,uuid)
  from public,anon,authenticated,service_role;
grant execute on function public.workspace_read_configuration(uuid),
  public.workspace_save_configuration(uuid,integer,text,boolean,numeric,text,boolean,integer,text,text,text,text),
  public.workspace_create_pipeline(uuid,text),public.workspace_set_default_pipeline(uuid,uuid),
  public.workspace_delete_pipeline_stage(uuid,uuid),public.workspace_delete_tag(uuid,uuid)
  to authenticated;
