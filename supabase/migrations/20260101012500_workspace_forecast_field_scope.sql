-- Forecast labels, horizon predicates and values derive from all five
-- explicit Deal fields. A hidden date/status/currency must not be inferred
-- through aggregate buckets or the existing report/CSV entry point.
create function private.workspace_legacy_forecast_fields_visible(p_org uuid)
returns boolean language sql stable security definer set search_path='' as $$
  select private.workspace_field_visible(p_org,'deal','value')
    and private.workspace_field_visible(p_org,'deal','probability')
    and private.workspace_field_visible(p_org,'deal','currency')
    and private.workspace_field_visible(p_org,'deal','expected_close_date')
    and private.workspace_field_visible(p_org,'deal','status')
$$;
revoke all on function private.workspace_legacy_forecast_fields_visible(uuid) from public,anon,authenticated,service_role;

create or replace function public.crm_report(p_org uuid,p_report text,p_from timestamptz,p_to timestamptz,p_filters jsonb default '{}'::jsonb)
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
  if p_report='quotations' and not private.quotation_pricing_allowed(p_org,false) then
    perform private.forbid('Your role cannot view this quotation report.');
  end if;
  if p_report='won_lost' and private.workspace_field_visible(p_org,'deal','lost_reason') is not true then
    perform private.forbid('Your role cannot view this report.');
  end if;
  if (p_report='lead_sources' or (p_report in ('leads_by_status','conversion') and
      p_filters->>'source_id' is not null)) and private.workspace_lead_source_visible(p_org) is not true then
    perform private.forbid('Your role cannot view this source report or filter.');
  end if;
  if p_report='forecast' and private.workspace_legacy_forecast_fields_visible(p_org) is not true then
    perform private.forbid('Your role cannot view this forecast.');
  end if;
  return private.crm_report(p_org,p_report,p_from,p_to,p_filters);
end;
$$;

-- A bounded forecast over existing open deals, never combining invoice currencies.
create or replace function public.workspace_currency_forecast(p_org uuid,p_start date,p_days int)
returns jsonb language plpgsql stable security definer set search_path=''
as $$
declare result jsonb; org_zone text; today date;
begin
 if not private.crm_allowed(p_org,'reports','reports.read',false) or
    not private.crm_allowed(p_org,'deals','deals.read',false) then perform private.forbid(); end if;
 if private.workspace_legacy_forecast_fields_visible(p_org) is not true then perform private.forbid(); end if;
 select coalesce(timezone,'Asia/Dubai') into org_zone from public.organizations where id=p_org;
 today:=(statement_timestamp() at time zone org_zone)::date;
 if p_start is null or p_start not between today-1 and today+1 or p_days is null or p_days not in (30,60,90) then
  raise exception 'Invalid forecast horizon' using errcode='22023';
 end if;
 with open_deals as (
  select d.currency::text as currency, d.value, coalesce(d.probability,s.probability) as probability,
    case when d.expected_close_date is null then 'undated'
      when d.expected_close_date<p_start then 'past'
      else 'period' end as bucket
  from public.deals d
  join public.pipeline_stages s on s.id=d.stage_id and s.organization_id=d.organization_id
  where d.organization_id=p_org and d.deleted_at is null and d.status='open'
    and (d.expected_close_date is null or d.expected_close_date < p_start+p_days)
    and private.workspace_report_row_visible(p_org,'deals','deals.read',d.owner_id)
 ), grouped as (
  select currency,bucket,count(*) as count,coalesce(sum(value),0) as pipeline_value,
    coalesce(round(sum(value*probability/100.0),2),0) as weighted_value
  from open_deals group by currency,bucket
 )
 select coalesce(jsonb_agg(to_jsonb(g) order by g.currency,g.bucket),'[]'::jsonb) into result from grouped g;
 return result;
end;
$$;
revoke all on function public.workspace_currency_forecast(uuid,date,int) from public,anon,authenticated,service_role;
grant execute on function public.workspace_currency_forecast(uuid,date,int) to authenticated;
