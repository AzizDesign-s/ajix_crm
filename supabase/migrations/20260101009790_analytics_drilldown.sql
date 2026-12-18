-- Report-only detail. Historical totals are grouped by invoices' own workspaces,
-- never attributed to a package that may have changed after invoicing.
create or replace function public.platform_analytics_drilldown(p_months integer, p_currency text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_month timestamptz := date_trunc('month', now());
  v_from timestamptz := v_month - make_interval(months => greatest(1, least(coalesce(p_months, 12), 36)) - 1);
  v_to timestamptz := v_month + interval '1 month';
  v_workspaces jsonb;
begin
  if not private.has_platform_permission('analytics.read') then perform private.forbid(); end if;
  if p_currency is null or p_currency !~ '^[A-Z]{3}$' then
    perform private.fail('Invalid analytics currency.');
  end if;

  if private.has_platform_permission('organizations.read') and private.has_platform_permission('billing.read') then
    with financial_rows as (
      select i.organization_id, i.total as invoiced, 0::numeric as collected, 1 as invoice_count, 0 as payment_count
      from public.billing_invoices i
      where i.currency = p_currency and i.status not in ('draft', 'void')
        and i.issue_date >= v_from::date and i.issue_date < v_to::date
      union all
      select i.organization_id, 0::numeric, p.amount, 0, 1
      from public.billing_payments p join public.billing_invoices i on i.id = p.invoice_id
      where i.currency = p_currency and i.status <> 'void'
        and p.paid_on >= v_from::date and p.paid_on < v_to::date
    ),
    ranked as (
      select r.organization_id as id, sum(r.invoiced) as invoiced, sum(r.collected) as collected,
        sum(r.invoice_count) as invoice_count, sum(r.payment_count) as payment_count
      from financial_rows r group by r.organization_id
      order by invoiced desc, collected desc, r.organization_id limit 20
    )
    select coalesce(jsonb_agg(jsonb_build_object(
      'id', r.id, 'name', o.name, 'invoiced', r.invoiced, 'collected', r.collected,
      'invoiceCount', r.invoice_count, 'paymentCount', r.payment_count
    ) order by r.invoiced desc, r.collected desc, r.id), '[]'::jsonb)
    into v_workspaces
    from ranked r join public.organizations o on o.id = r.id;
  end if;

  return jsonb_build_object(
    'workspaces', v_workspaces,
    'packages', coalesce((
      select jsonb_agg(jsonb_build_object('id', k.id, 'name', k.name, 'active', k.active, 'trialing', k.trialing)
        order by (k.active + k.trialing) desc, k.id)
      from (
        select p.id, p.name,
          count(*) filter (where s.status = 'active') as active,
          count(*) filter (where s.status = 'trialing') as trialing
        from public.subscriptions s
        join public.package_versions v on v.id = s.package_version_id
        join public.packages p on p.id = v.package_id
        where s.currency = p_currency and s.status in ('active', 'trialing')
        group by p.id, p.name
        order by count(*) desc, p.id limit 20
      ) k
    ), '[]'::jsonb),
    'churn', (
      select jsonb_build_object(
        'cancel', count(*) filter (where h.event = 'cancel'),
        'graceExpired', count(*) filter (where h.event = 'grace_expired')
      )
      from public.subscription_history h
      where h.event in ('cancel', 'grace_expired') and h.created_at >= v_from and h.created_at < v_to
    )
  );
end;
$$;

revoke execute on function public.platform_analytics_drilldown(integer, text) from public, anon;
grant execute on function public.platform_analytics_drilldown(integer, text) to authenticated;
