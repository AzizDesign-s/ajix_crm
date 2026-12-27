create table private.workspace_monthly_sales_targets(
 organization_id uuid not null references public.organizations(id) on delete cascade,
 month_start date not null check(extract(day from month_start)=1),
 currency char(3) not null check(currency ~ '^[A-Z]{3}$'),
 target numeric(14,2) not null check(target>0),
 configured_by uuid not null,
 configured_at timestamptz not null default statement_timestamp(),
 primary key(organization_id,month_start,currency)
);
alter table private.workspace_monthly_sales_targets enable row level security;
revoke all on private.workspace_monthly_sales_targets from public,anon,authenticated,service_role;

create index deals_workspace_won_sales_window_idx on public.deals(organization_id,currency,won_at)
where deleted_at is null and status='won' and won_at is not null;

create function private.require_workspace_full_sales_metrics(p_org uuid) returns void
language plpgsql stable security definer set search_path='' as $$
begin
 if not private.crm_allowed(p_org,'reports','reports.read',false)
   or not private.crm_allowed(p_org,'deals','deals.read',false)
   or private.permission_scope(p_org,'reports.read') is distinct from 'all'::public.record_scope
   or private.permission_scope(p_org,'deals.read') is distinct from 'all'::public.record_scope
   or exists(select 1 from public.organization_memberships m
     join public.organization_roles r on r.organization_id=m.organization_id and r.id=m.role_id
     join public.field_permissions f on f.organization_id=m.organization_id and f.role_id=m.role_id
     where m.organization_id=p_org and m.user_id=(select auth.uid()) and m.status='active'
       and not r.is_superuser and f.entity='deal' and f.field in ('value','currency') and f.access='hidden')
 then perform private.forbid(); end if;
end;
$$;

create function private.workspace_sales_target_period(p_org uuid)
returns table(month_start date,currency text,timezone text)
language sql stable security definer set search_path='' as $$
  select date_trunc('month',statement_timestamp() at time zone safe.tz)::date, o.currency::text, safe.tz
  from public.organizations o
  cross join lateral (select case when exists(select 1 from pg_timezone_names z where z.name=o.timezone)
    then o.timezone else 'UTC' end as tz) safe
  where o.id=p_org
$$;
revoke all on function private.require_workspace_full_sales_metrics(uuid),private.workspace_sales_target_period(uuid)
from public,anon,authenticated,service_role;

create function public.workspace_monthly_sales_target(p_org uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare
 period record;
 achieved numeric;
 target_amount numeric;
begin
 perform private.require_workspace_full_sales_metrics(p_org);
 select * into period from private.workspace_sales_target_period(p_org);
 if not found then return null; end if;
 select coalesce(sum(d.value),0) into achieved from public.deals d
 where d.organization_id=p_org and d.status='won' and d.deleted_at is null and d.currency=period.currency
   and d.won_at >= (period.month_start::timestamp at time zone period.timezone)
   and d.won_at < ((period.month_start+interval '1 month') at time zone period.timezone);
 select t.target into target_amount from private.workspace_monthly_sales_targets t
 where t.organization_id=p_org and t.month_start=period.month_start and t.currency=period.currency;
 return jsonb_build_object('month_start',period.month_start,'currency',period.currency,'timezone',period.timezone,
   'target',target_amount,'achieved',achieved,'can_set',private.crm_allowed(p_org,'settings','settings.manage',true));
end;
$$;

create function public.set_workspace_monthly_sales_target(p_org uuid,p_month date,p_currency text,p_target numeric)
returns text language plpgsql security definer set search_path='' as $$
declare period record;
begin
 perform private.require_workspace_full_sales_metrics(p_org);
 if not private.crm_allowed(p_org,'settings','settings.manage',true) or (select auth.uid()) is null then perform private.forbid(); end if;
 if p_target is null or p_target<=0 or p_target>=1000000000000 or p_target<>trunc(p_target,2)
 then raise exception 'Enter a positive sales target with at most two decimal digits.' using errcode='22023'; end if;
 perform pg_advisory_xact_lock(hashtextextended(p_org::text,0));
 select * into period from private.workspace_sales_target_period(p_org);
 if not found or p_month is distinct from period.month_start or p_currency is distinct from period.currency then return 'stale'; end if;
 insert into private.workspace_monthly_sales_targets as previous(organization_id,month_start,currency,target,configured_by)
 values(p_org,period.month_start,period.currency,p_target,(select auth.uid()))
 on conflict(organization_id,month_start,currency) do update set target=excluded.target,configured_by=excluded.configured_by,
 configured_at=statement_timestamp() where previous.target is distinct from excluded.target;
 if not found then return 'unchanged'; end if;
 perform private.log_audit('organization',p_org,'sales_target.configured','workspace_monthly_sales_targets',null,null,
  jsonb_build_object('month_start',period.month_start,'currency',period.currency));
 return 'saved';
end;
$$;
revoke all on function public.workspace_monthly_sales_target(uuid),public.set_workspace_monthly_sales_target(uuid,date,text,numeric)
from public,anon,authenticated,service_role;
grant execute on function public.workspace_monthly_sales_target(uuid),public.set_workspace_monthly_sales_target(uuid,date,text,numeric) to authenticated;
