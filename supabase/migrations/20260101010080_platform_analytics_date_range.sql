create function public.platform_analytics_date_range(p_from date,p_through date,p_currency text)
returns jsonb language plpgsql stable security definer set search_path=''
as $$
declare days integer; result jsonb;
begin
 if not private.has_platform_permission('analytics.read') then perform private.forbid(); end if;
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
revoke all on function public.platform_analytics_date_range(date,date,text) from public, anon, authenticated;
grant execute on function public.platform_analytics_date_range(date,date,text) to authenticated;
