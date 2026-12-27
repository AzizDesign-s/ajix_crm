-- Same-day workspace hours, one window shared by enabled weekdays (Monday = 0).
-- Existing configuration projection, writer permission, and organization_settings_audit are retained.
create or replace function public.workspace_read_configuration(p_org uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare result jsonb;
begin
  if (select auth.uid()) is null or not private.crm_allowed(p_org,'settings','settings.manage',false)
    then perform private.forbid(); end if;
  select jsonb_build_object(
    'fiscal_year_start_month',s.fiscal_year_start_month,'date_format',s.date_format,
    'tax_settings',jsonb_build_object('vat_enabled',s.tax_settings->'vat_enabled','default_rate',s.tax_settings->'default_rate','tax_label',s.tax_settings->'tax_label'),
    'quotation_settings',jsonb_build_object('approval_required',s.quotation_settings->'approval_required','validity_days',s.quotation_settings->'validity_days','prefix',s.quotation_settings->'prefix','default_terms',s.quotation_settings->'default_terms'),
    'business_hours',jsonb_build_object('start',s.business_hours->'start','end',s.business_hours->'end','days',s.business_hours->'days'))
  into result from public.organization_settings s where s.organization_id=p_org;
  return result;
end;
$$;

create function public.workspace_save_configuration_with_schedule(
  p_org uuid,p_fiscal_month integer,p_date_format text,p_vat_enabled boolean,p_default_rate numeric,
  p_tax_label text,p_approval_required boolean,p_validity_days integer,p_prefix text,p_default_terms text,
  p_business_start text,p_business_end text,p_business_days integer[]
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
      and p_business_end ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
      and p_business_end collate "C" > p_business_start collate "C") is not true
    then raise exception 'Invalid workspace configuration' using errcode='22023'; end if;
  if p_business_days is not null and (
    array_ndims(p_business_days) <> 1 or cardinality(p_business_days) not between 1 and 7
    or exists (select 1 from unnest(p_business_days) d where d is null or d not between 0 and 6)
    or (select count(distinct d) from unnest(p_business_days) d) <> cardinality(p_business_days)
  ) then raise exception 'Invalid workspace working days' using errcode='22023'; end if;
  update public.organization_settings s set fiscal_year_start_month=p_fiscal_month,date_format=p_date_format,
    tax_settings=s.tax_settings||jsonb_build_object('vat_enabled',p_vat_enabled,'default_rate',p_default_rate,'tax_label',btrim(p_tax_label)),
    quotation_settings=s.quotation_settings||jsonb_build_object('approval_required',p_approval_required,'validity_days',p_validity_days,'prefix',p_prefix,'default_terms',coalesce(p_default_terms,'')),
    business_hours=s.business_hours||jsonb_build_object('start',p_business_start,'end',p_business_end)
      || case when p_business_days is null then '{}'::jsonb else
           jsonb_build_object('days',(select jsonb_agg(d order by d) from unnest(p_business_days) d))
         end,updated_by=(select auth.uid())
    where s.organization_id=p_org;
  if not found then perform private.forbid(); end if;
end;
$$;

revoke all on function public.workspace_save_configuration_with_schedule(uuid,integer,text,boolean,numeric,text,boolean,integer,text,text,text,text,integer[]) from public,anon,authenticated,service_role;
grant execute on function public.workspace_save_configuration_with_schedule(uuid,integer,text,boolean,numeric,text,boolean,integer,text,text,text,text,integer[]) to authenticated;

-- Preserve older clients without letting their schedules bypass the new time validation.
create or replace function public.workspace_save_configuration(
  p_org uuid,p_fiscal_month integer,p_date_format text,p_vat_enabled boolean,p_default_rate numeric,
  p_tax_label text,p_approval_required boolean,p_validity_days integer,p_prefix text,p_default_terms text,
  p_business_start text,p_business_end text
) returns void language sql security invoker set search_path='' as $$
  select public.workspace_save_configuration_with_schedule(
    p_org,p_fiscal_month,p_date_format,p_vat_enabled,p_default_rate,p_tax_label,p_approval_required,
    p_validity_days,p_prefix,p_default_terms,p_business_start,p_business_end,null::integer[]);
$$;