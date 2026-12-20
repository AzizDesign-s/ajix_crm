create function private.platform_analytics_range_totals(p_from date,p_through date,p_currency text)
returns jsonb language plpgsql stable security definer set search_path=''
as $$
declare days integer; result jsonb;
begin
 if p_from is null or p_through is null or p_currency is null
   or p_from < date '2000-01-01' or p_through > (statement_timestamp() at time zone 'UTC')::date
   or p_through - p_from not between 0 and 365 or p_currency !~ '^[A-Z]{3}$'
   then raise exception 'Invalid reporting range' using errcode='22023'; end if;
 if p_currency <> 'AED' and not exists (
   select 1 from public.billing_invoices i where i.currency=p_currency and i.status not in ('draft','void')
 ) then raise exception 'Unavailable currency' using errcode='22023'; end if;
 days := p_through-p_from+1;
 with periods as (
   select 'current' as period,p_from as start_date,p_through as end_date
   union all
   select 'prior',p_from-days,p_from-1
 )
 select jsonb_object_agg(w.period,jsonb_build_object(
   'from',w.start_date,'through',w.end_date,
   'new_organizations',(select count(*) from public.organizations o
     where o.created_at >= (w.start_date::timestamp at time zone 'UTC')
       and o.created_at < ((w.end_date+1)::timestamp at time zone 'UTC')),
   'invoiced',(select coalesce(sum(i.total),0) from public.billing_invoices i
     where i.currency=p_currency and i.status not in ('draft','void')
       and i.issue_date between w.start_date and w.end_date),
   'collected',(select coalesce(sum(p.amount),0) from public.billing_payments p
     join public.billing_invoices i on i.id=p.invoice_id
     where i.currency=p_currency and i.status <> 'void' and p.paid_on between w.start_date and w.end_date)
 )) into result from periods w;
 return jsonb_build_object('currency',p_currency)||result;
end;
$$;

create or replace function public.platform_analytics_date_range(p_from date,p_through date,p_currency text)
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
  if not private.has_platform_permission('analytics.read') then perform private.forbid(); end if;
  return private.platform_analytics_range_totals(p_from,p_through,p_currency);
end;
$$;
revoke all on function private.platform_analytics_range_totals(date,date,text) from public,anon,authenticated,service_role;

create table private.platform_analytics_refresh (
  user_id uuid primary key references auth.users(id) on delete cascade,
  factor_id uuid not null,
  frequency text not null check (frequency in ('daily','weekly')),
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  expires_at timestamptz,
  next_at timestamptz,
  last_at timestamptz,
  last_result jsonb,
  check ((next_at is null) = (expires_at is null)),
  check ((last_at is null) = (last_result is null))
);
alter table private.platform_analytics_refresh enable row level security;
revoke all on private.platform_analytics_refresh from public,anon,authenticated,service_role;
create index platform_analytics_refresh_due on private.platform_analytics_refresh(next_at) where next_at is not null;

create function private.next_platform_analytics_refresh(p_now timestamptz,p_frequency text)
returns timestamptz language sql immutable strict set search_path='' as $$
  select (case p_frequency when 'daily' then date_trunc('day',p_now at time zone 'UTC') + interval '1 day'
    when 'weekly' then date_trunc('week',p_now at time zone 'UTC') + interval '7 days' end) at time zone 'UTC'
$$;
revoke all on function private.next_platform_analytics_refresh(timestamptz,text) from public,anon,authenticated,service_role;

create function public.read_platform_analytics_refresh()
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
  if not private.has_platform_permission('analytics.read')
    or coalesce((select auth.jwt())->>'aal','') <> 'aal2' then perform private.forbid(); end if;
  return (select jsonb_build_object('frequency',frequency,'currency',currency,'next_at',next_at,
    'expires_at',expires_at,'last_at',last_at,'last_result',last_result)
    from private.platform_analytics_refresh where user_id=(select auth.uid()));
end;
$$;

create function public.set_platform_analytics_refresh(p_frequency text,p_currency text,p_enable boolean)
returns void language plpgsql security definer set search_path='' as $$
declare owner_id uuid := (select auth.uid()); verified_factor uuid; v_now timestamptz := statement_timestamp();
begin
  if not private.has_platform_permission('analytics.read')
    or coalesce((select auth.jwt())->>'aal','') <> 'aal2' then perform private.forbid(); end if;
  if p_enable is null then raise exception 'Invalid schedule' using errcode='22023'; end if;
  if not p_enable then
    delete from private.platform_analytics_refresh where user_id=owner_id;
    return;
  end if;
  select id into verified_factor from auth.mfa_factors
    where user_id=owner_id and status='verified' order by id limit 1;
  if verified_factor is null then perform private.forbid(); end if;
  if p_frequency is null or p_frequency not in ('daily','weekly') or p_currency is null or p_currency !~ '^[A-Z]{3}$'
    or (p_currency<>'AED' and not exists (select 1 from public.billing_invoices i
      where i.currency=p_currency and i.status not in ('draft','void'))) then
    raise exception 'Invalid schedule' using errcode='22023';
  end if;
  insert into private.platform_analytics_refresh(user_id,factor_id,frequency,currency,next_at,expires_at)
    values(owner_id,verified_factor,p_frequency,p_currency,private.next_platform_analytics_refresh(v_now,p_frequency),
      v_now+interval '720 hours')
  on conflict(user_id) do update set factor_id=excluded.factor_id,frequency=excluded.frequency,currency=excluded.currency,
    next_at=excluded.next_at,expires_at=excluded.expires_at,last_at=null,last_result=null;
end;
$$;

create function public.run_platform_analytics_refresh()
returns integer language plpgsql security definer set search_path='' as $$
declare
  plan private.platform_analytics_refresh%rowtype;
  v_now timestamptz := statement_timestamp();
  v_day date;
  v_count int := 0;
begin
  for plan in select * from private.platform_analytics_refresh
    where next_at <= v_now order by next_at,user_id limit 25 for update skip locked
  loop
    if plan.expires_at <= v_now or not exists (
      select 1 from public.platform_users pu join public.platform_role_permissions rp on rp.role_id=pu.role_id
      where pu.user_id=plan.user_id and pu.status='active' and rp.permission_key in ('analytics.read','platform.all')
    ) or not exists (select 1 from auth.mfa_factors f where f.id=plan.factor_id and f.user_id=plan.user_id and f.status='verified')
    or (plan.currency<>'AED' and not exists (select 1 from public.billing_invoices i
      where i.currency=plan.currency and i.status not in ('draft','void'))) then
      update private.platform_analytics_refresh set next_at=null,expires_at=null,last_at=null,last_result=null
        where user_id=plan.user_id;
      continue;
    end if;
    v_day := ((private.next_platform_analytics_refresh(v_now,plan.frequency) at time zone 'UTC')::date)
      - case when plan.frequency='daily' then 1 else 7 end;
    update private.platform_analytics_refresh set
      last_result=private.platform_analytics_range_totals(
        v_day - case when plan.frequency='daily' then 1 else 7 end,v_day-1,plan.currency),
      last_at=v_now,next_at=private.next_platform_analytics_refresh(v_now,plan.frequency)
      where user_id=plan.user_id;
    v_count := v_count+1;
  end loop;
  return v_count;
end;
$$;
revoke all on function public.read_platform_analytics_refresh() from public,anon,authenticated,service_role;
revoke all on function public.set_platform_analytics_refresh(text,text,boolean) from public,anon,authenticated,service_role;
revoke all on function public.run_platform_analytics_refresh() from public,anon,authenticated,service_role;
grant execute on function public.read_platform_analytics_refresh() to authenticated;
grant execute on function public.set_platform_analytics_refresh(text,text,boolean) to authenticated;
grant execute on function public.run_platform_analytics_refresh() to service_role;

