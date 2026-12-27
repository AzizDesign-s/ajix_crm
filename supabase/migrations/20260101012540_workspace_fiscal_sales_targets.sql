-- Independent fiscal-quarter and fiscal-year targets. Never derive targets from monthly allocations.
create table private.workspace_fiscal_sales_targets(
  organization_id uuid not null references public.organizations(id) on delete cascade,
  kind text not null check(kind in ('quarter','year')),
  period_start date not null check(extract(day from period_start)=1),
  period_end date not null,
  fiscal_start_month int not null check(fiscal_start_month between 1 and 12),
  currency text not null check(currency~'^[A-Z]{3}$'),
  timezone text not null check(length(timezone) between 1 and 100),
  target numeric(14,2) not null check(target>0),
  configured_by uuid not null,
  configured_at timestamptz not null default statement_timestamp(),
  primary key(organization_id,kind,period_start,fiscal_start_month,currency,timezone),
  check(period_end=(period_start+case when kind='quarter' then interval '3 months' else interval '1 year' end)::date),
  check(case when kind='year' then extract(month from period_start)=fiscal_start_month
    else mod(extract(month from period_start)::int-fiscal_start_month+12,3)=0 end)
);
alter table private.workspace_fiscal_sales_targets enable row level security;
revoke all on private.workspace_fiscal_sales_targets from public,anon,authenticated,service_role;

create function private.require_workspace_fiscal_sales_metrics(p_org uuid)
returns void language plpgsql stable security definer set search_path='' as $$
begin
  perform private.require_workspace_full_sales_metrics(p_org);
  if not exists(select 1 from public.organization_memberships m where m.organization_id=p_org
      and m.user_id=(select auth.uid()) and m.status='active' and m.license_key='full')
    or exists(select 1 from unnest(array['value','currency','status','won_at']) f(field)
      where private.workspace_field_visible(p_org,'deal',f.field) is not true)
    then perform private.forbid(); end if;
end; $$;
revoke all on function private.require_workspace_fiscal_sales_metrics(uuid) from public,anon,authenticated,service_role;

-- Use the configured fiscal start month and the existing workspace-local period time zone.
-- No calendar-year fallback if the organization has no configuration row.
create function private.workspace_fiscal_sales_target_period(p_org uuid,p_kind text)
returns table(period_start date,period_end date,fiscal_start_month int,quarter_no int,currency text,timezone text)
language sql stable security definer set search_path='' as $$
  with base as (
    select s.fiscal_year_start_month as first_month,p.currency,p.timezone,
      (statement_timestamp() at time zone p.timezone)::date as today
    from private.workspace_sales_target_period(p_org) p
    join public.organization_settings s on s.organization_id=p_org
  ), fiscal as (
    select b.*,make_date(extract(year from b.today)::int-
      case when extract(month from b.today)<b.first_month then 1 else 0 end,b.first_month,1) as fiscal_start,
      (mod(extract(month from b.today)::int-b.first_month+12,12)/3)::int as quarter_index
    from base b
  ), periods as (
    select f.*,case when p_kind='quarter' then (f.fiscal_start+make_interval(months=>f.quarter_index*3))::date
      else f.fiscal_start end as start_on
    from fiscal f where p_kind in ('quarter','year')
  )
  select start_on,(start_on+case when p_kind='quarter' then interval '3 months' else interval '1 year' end)::date,
    first_month,case when p_kind='quarter' then quarter_index+1 end,periods.currency,periods.timezone
  from periods
$$;
revoke all on function private.workspace_fiscal_sales_target_period(uuid,text) from public,anon,authenticated,service_role;

create function public.workspace_fiscal_sales_targets(p_org uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare results jsonb; can_set boolean; as_of timestamptz:=statement_timestamp();
begin
  perform private.require_workspace_fiscal_sales_metrics(p_org);
  can_set:=coalesce((select auth.jwt())->>'aal','')='aal2'
    and private.crm_allowed(p_org,'settings','settings.manage',true);
  select jsonb_build_object('can_set',can_set,'periods',coalesce(jsonb_agg(jsonb_build_object(
    'kind',k.kind,'period_start',p.period_start,'period_end',p.period_end,'fiscal_start_month',p.fiscal_start_month,
    'quarter_no',p.quarter_no,'currency',p.currency,'timezone',p.timezone,
    'target',s.target::text,'achieved',r.wins::text,
    'remaining',case when s.target is not null then greatest(s.target-r.wins,0)::text end,
    'percentage',case when s.target>0 then round(r.wins*100/s.target,1)::text end
  ) order by k.kind),'[]'::jsonb)) into results
  from (values('quarter'),('year')) k(kind)
  cross join lateral private.workspace_fiscal_sales_target_period(p_org,k.kind) p
  left join private.workspace_fiscal_sales_targets s on s.organization_id=p_org and s.kind=k.kind
    and s.period_start=p.period_start and s.period_end=p.period_end and s.currency=p.currency
    and s.timezone=p.timezone and s.fiscal_start_month=p.fiscal_start_month
  cross join lateral (
    select coalesce(sum(d.value),0) wins
    from public.deals d where d.organization_id=p_org and d.deleted_at is null and d.status='won'
      and d.currency=p.currency and d.won_at>=p.period_start::timestamp at time zone p.timezone
      and d.won_at<p.period_end::timestamp at time zone p.timezone and d.won_at<=as_of
      and private.crm_can(p_org,'deals','deals.read',d.owner_id,false)
      and private.crm_can(p_org,'reports','reports.read',d.owner_id,false)
  ) r;
  if jsonb_array_length(results->'periods')<>2 then perform private.fail('Fiscal period unavailable.'); end if;
  return results;
end; $$;
revoke all on function public.workspace_fiscal_sales_targets(uuid) from public,anon,authenticated,service_role;
grant execute on function public.workspace_fiscal_sales_targets(uuid) to authenticated;

create function public.set_workspace_fiscal_sales_target(p_org uuid,p_kind text,p_start date,p_end date,
  p_fiscal_start int,p_currency text,p_timezone text,p_expected numeric,p_target numeric)
returns text language plpgsql security definer set search_path='' as $$
declare period record; prior numeric; actor uuid:=(select auth.uid());
begin
  perform private.require_workspace_fiscal_sales_metrics(p_org);
  if actor is null or coalesce((select auth.jwt())->>'aal','')<>'aal2'
    or not private.crm_allowed(p_org,'settings','settings.manage',true) then perform private.forbid(); end if;
  if p_kind is null or p_kind not in ('quarter','year') or p_target is null or p_target<=0
    or p_target>=1000000000000 or p_target<>trunc(p_target,2)
    or (p_expected is not null and (p_expected<=0 or p_expected>=1000000000000 or p_expected<>trunc(p_expected,2)))
    then raise exception 'Enter a positive fiscal sales target with at most two decimal digits.' using errcode='22023'; end if;

  -- Serialize against other organization target writers and stabilize period configuration.
  perform pg_advisory_xact_lock(hashtextextended(p_org::text,0));
  perform 1 from public.organizations where id=p_org for share;
  perform 1 from public.organization_settings where organization_id=p_org for share;
  perform 1 from public.organization_memberships m join public.organization_roles r on r.id=m.role_id and r.organization_id=m.organization_id
    where m.organization_id=p_org and m.user_id=actor and m.status='active' and m.license_key='full' for share of m,r;
  if not found then perform private.forbid(); end if;
  perform private.require_workspace_fiscal_sales_metrics(p_org);
  if not private.crm_allowed(p_org,'settings','settings.manage',true) then perform private.forbid(); end if;
  select * into period from private.workspace_fiscal_sales_target_period(p_org,p_kind);
  if not found or p_start is distinct from period.period_start or p_end is distinct from period.period_end
    or p_fiscal_start is distinct from period.fiscal_start_month or p_currency is distinct from period.currency
    or p_timezone is distinct from period.timezone then return 'stale'; end if;

  select t.target into prior from private.workspace_fiscal_sales_targets t
    where t.organization_id=p_org and t.kind=p_kind and t.period_start=period.period_start
      and t.fiscal_start_month=period.fiscal_start_month and t.currency=period.currency and t.timezone=period.timezone;
  if prior is distinct from p_expected then return 'conflict'; end if;
  if prior is not distinct from p_target then return 'unchanged'; end if;
  insert into private.workspace_fiscal_sales_targets(organization_id,kind,period_start,period_end,fiscal_start_month,currency,timezone,target,configured_by)
    values(p_org,p_kind,period.period_start,period.period_end,period.fiscal_start_month,period.currency,period.timezone,p_target,actor)
    on conflict(organization_id,kind,period_start,fiscal_start_month,currency,timezone)
    do update set target=excluded.target,configured_by=excluded.configured_by,configured_at=statement_timestamp();
  perform private.log_audit('organization',p_org,'fiscal_sales_target.configured','workspace_fiscal_sales_targets',null,null,
    jsonb_build_object('kind',p_kind,'period_start',period.period_start,'period_end',period.period_end,
      'fiscal_start_month',period.fiscal_start_month,'currency',period.currency,'timezone',period.timezone));
  return 'saved';
end; $$;
revoke all on function public.set_workspace_fiscal_sales_target(uuid,text,date,date,int,text,text,numeric,numeric)
  from public,anon,authenticated,service_role;
grant execute on function public.set_workspace_fiscal_sales_target(uuid,text,date,date,int,text,text,numeric,numeric) to authenticated;
