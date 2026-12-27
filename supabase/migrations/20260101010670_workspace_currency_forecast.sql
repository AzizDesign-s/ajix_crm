-- A bounded forecast over existing open deals, never combining invoice currencies.
create function public.workspace_currency_forecast(p_org uuid,p_start date,p_days int)
returns jsonb language plpgsql stable security definer set search_path=''
as $$
declare result jsonb; org_zone text; today date;
begin
 if not private.crm_allowed(p_org,'reports','reports.read',false) or
    not private.crm_allowed(p_org,'deals','deals.read',false) then perform private.forbid(); end if;
 if exists(
   select 1 from public.organization_memberships m join public.organization_roles r
    on r.id=m.role_id and r.organization_id=m.organization_id
   join public.field_permissions f on f.role_id=r.id and f.organization_id=r.organization_id
   where m.organization_id=p_org and m.user_id=(select auth.uid()) and m.status='active'
    and not r.is_superuser and f.entity='deal' and f.field in ('value','probability') and f.access='hidden'
 ) then perform private.forbid(); end if;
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
    and private.crm_can(p_org,'deals','deals.read',d.owner_id,false)
 ), grouped as (
  select currency,bucket,count(*) as count,coalesce(sum(value),0) as pipeline_value,
    coalesce(round(sum(value*probability/100.0),2),0) as weighted_value
  from open_deals group by currency,bucket
 )
 select coalesce(jsonb_agg(to_jsonb(g) order by g.currency,g.bucket),'[]'::jsonb) into result from grouped g;
 return result;
end;
$$;
revoke all on function public.workspace_currency_forecast(uuid,date,int) from public,anon,authenticated;
grant execute on function public.workspace_currency_forecast(uuid,date,int) to authenticated;
