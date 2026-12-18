-- Preserve existing analytics metrics and API; add a separately permission-checked currency series.
create or replace function public.platform_analytics_currency(p_months integer, p_currency text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_currency text := 'AED';
  v_options text[];
  v_start timestamptz := date_trunc('month', now()) - make_interval(months => greatest(1, least(coalesce(p_months, 12), 36)) - 1);
  v_monthly jsonb;
begin
  if not private.has_platform_permission('analytics.read') then perform private.forbid(); end if;

  select array_agg(code order by (code <> 'AED'), code) into v_options
  from (
    select 'AED'::text as code
    union
    select i.currency::text
    from public.billing_invoices i
    where i.status not in ('draft', 'void') and i.currency::text ~ '^[A-Z]{3}$'
  ) codes;

  -- The URL is untrusted. Only report currencies in scope, or the AED default.
  if p_currency = any(v_options) then v_currency := p_currency; end if;

  with months as (
    select m as first_day from generate_series(v_start, date_trunc('month', now()), interval '1 month') m
  )
  select jsonb_agg(jsonb_build_object(
    'month', to_char(m.first_day, 'YYYY-MM'),
    'invoiced', coalesce((
      select sum(i.total) from public.billing_invoices i
      where i.currency = v_currency and i.status not in ('draft', 'void')
        and i.issue_date >= m.first_day::date and i.issue_date < (m.first_day + interval '1 month')::date
    ), 0),
    'collected', coalesce((
      select sum(p.amount) from public.billing_payments p
      join public.billing_invoices i on i.id = p.invoice_id
      where i.currency = v_currency and i.status <> 'void'
        and p.paid_on >= m.first_day::date and p.paid_on < (m.first_day + interval '1 month')::date
    ), 0)
  ) order by m.first_day) into v_monthly
  from months m;

  return jsonb_build_object('currency', v_currency, 'currencies', v_options, 'monthly', v_monthly);
end;
$$;

revoke execute on function public.platform_analytics_currency(integer, text) from public, anon;
grant execute on function public.platform_analytics_currency(integer, text) to authenticated;
