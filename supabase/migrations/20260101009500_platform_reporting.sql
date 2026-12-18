-- Align reporting with AED scope, current records, and audit permissions.
begin;

create or replace function public.platform_dashboard(p_from timestamptz, p_to timestamptz)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not private.has_platform_permission('dashboard.read') then perform private.forbid(); end if;
  return jsonb_build_object(
    'organizations', (select jsonb_build_object(
        'total', count(*),
        'active', count(*) filter (where o.status = 'active'),
        'suspended', count(*) filter (where o.status = 'suspended'),
        'archived', count(*) filter (where o.status = 'archived'),
        'offboarding', count(*) filter (where o.status = 'offboarding'),
        'trial', (select count(*) from public.subscriptions s where s.status = 'trialing'),
        'new_in_period', count(*) filter (where o.created_at between p_from and p_to))
      from public.organizations o),
    'users', jsonb_build_object(
      'total', (select count(*) from public.organization_memberships where status <> 'invited'),
      'active', (select count(*) from public.organization_memberships where status = 'active'),
      'platform_staff', (select count(*) from public.platform_users where status = 'active')),
    'subscriptions', coalesce((select jsonb_object_agg(status, n) from (
      select status::text, count(*) n from public.subscriptions where status in ('trialing', 'active', 'grace', 'suspended') group by status) x), '{}'::jsonb),
    'packages', coalesce((select jsonb_agg(x order by x.count desc) from (
      select pk.name, count(*) as count from public.subscriptions s
      join public.package_versions pv on pv.id = s.package_version_id join public.packages pk on pk.id = pv.package_id
      where s.status in ('trialing', 'active', 'grace') group by pk.name) x), '[]'::jsonb),
    'revenue', jsonb_build_object(
      'mrr', (select coalesce(round(sum(case when s.billing_cycle = 'annual' then s.price / 12 else s.price end), 2), 0)
              from public.subscriptions s where s.currency = 'AED' and s.status in ('active', 'grace')),
      'arr', (select coalesce(round(sum(case when s.billing_cycle = 'annual' then s.price else s.price * 12 end), 2), 0)
              from public.subscriptions s where s.currency = 'AED' and s.status in ('active', 'grace')),
      'collected_in_period', (select coalesce(sum(p.amount), 0) from public.billing_payments p join public.billing_invoices i on i.id = p.invoice_id where i.currency = 'AED' and i.status <> 'void' and p.paid_on between p_from::date and p_to::date),
      'invoiced_in_period', (select coalesce(sum(i.total), 0) from public.billing_invoices i where i.currency = 'AED' and i.status not in ('draft', 'void') and i.issue_date between p_from::date and p_to::date),
      'outstanding', (select coalesce(sum(i.balance_due), 0) from public.billing_invoices i where i.currency = 'AED' and i.status in ('issued', 'partially_paid', 'overdue')),
      'overdue', (select coalesce(sum(i.balance_due), 0) from public.billing_invoices i where i.currency = 'AED' and i.status in ('issued', 'partially_paid', 'overdue') and i.due_date < (now() at time zone 'Asia/Dubai')::date)),
    'renewals', coalesce((select jsonb_agg(x order by x.current_period_end) from (
      select s.organization_id, o.name, s.status, s.current_period_end, s.price, s.billing_cycle
      from public.subscriptions s join public.organizations o on o.id = s.organization_id
      where s.status in ('active', 'trialing', 'grace') and s.current_period_end between now() and now() + interval '30 days'
      order by s.current_period_end, s.id limit 10) x), '[]'::jsonb),
    'growth', coalesce((select jsonb_agg(x order by x.month) from (
      select to_char(m, 'YYYY-MM') as month,
             (select count(*) from public.organizations o where o.created_at < m + interval '1 month') as total,
             (select count(*) from public.organizations o where date_trunc('month', o.created_at) = m) as added
      from generate_series(date_trunc('month', now()) - interval '11 months', date_trunc('month', now()), interval '1 month') m) x), '[]'::jsonb),
    'storage', jsonb_build_object(
      'used_bytes', (select coalesce(sum(storage_used_bytes), 0) from public.organizations),
      'top', coalesce((select jsonb_agg(x) from (select id, name, storage_used_bytes from public.organizations order by storage_used_bytes desc limit 5) x), '[]'::jsonb)),
    'activity', jsonb_build_object(
      'leads_created', (select count(*) from public.leads where created_at between p_from and p_to),
      'deals_created', (select count(*) from public.deals where created_at between p_from and p_to),
      'quotations_created', (select count(*) from public.quotations where created_at between p_from and p_to)),
    'health', jsonb_build_object(
      'failed_jobs', (select count(*) from public.background_jobs where status in ('failed', 'dead')),
      'queued_jobs', (select count(*) from public.background_jobs where status = 'queued'),
      'failed_webhooks_24h', (select count(*) from public.webhook_events where status in ('failed', 'rejected') and received_at > now() - interval '24 hours'),
      'open_tickets', (select count(*) from public.support_tickets where status in ('open', 'in_progress'))),
    'recent_actions', case when private.has_platform_permission('audit.read') then
      coalesce((select jsonb_agg(x order by x.created_at desc, x.id desc) from (
        select a.id, a.created_at, a.action
        from public.audit_logs a where a.scope = 'platform'
        order by a.created_at desc, a.id desc limit 10) x), '[]'::jsonb)
      else '[]'::jsonb end
  );
end;
$$;

create or replace function public.platform_analytics(p_months int default 12)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not private.has_platform_permission('analytics.read') then perform private.forbid(); end if;
  return jsonb_build_object(
    'monthly', coalesce((select jsonb_agg(x order by x.month) from (
      select to_char(m, 'YYYY-MM') as month,
        (select count(*) from public.organizations o where date_trunc('month', o.created_at) = m) as new_organizations,
        (select coalesce(sum(p.amount), 0) from public.billing_payments p join public.billing_invoices i on i.id = p.invoice_id where i.currency = 'AED' and i.status <> 'void' and date_trunc('month', p.paid_on) = m) as collected,
        (select coalesce(sum(i.total), 0) from public.billing_invoices i where i.currency = 'AED' and i.status not in ('draft', 'void') and date_trunc('month', i.issue_date) = m) as invoiced,
        (select count(*) from public.subscription_history h where h.event in ('cancel', 'grace_expired') and date_trunc('month', h.created_at) = m) as churn_events,
        (select count(*) from public.subscription_history h where h.event = 'renew' and date_trunc('month', h.created_at) = m) as renewals,
        (select count(*) from public.subscription_history h where h.event = 'period_ended' and date_trunc('month', h.created_at) = m) as periods_ended,
        (select count(*) from public.organization_memberships mm where date_trunc('month', mm.joined_at) = m) as users_joined
      from generate_series(date_trunc('month', now()) - make_interval(months => greatest(1, least(p_months, 36)) - 1), date_trunc('month', now()), interval '1 month') m) x), '[]'::jsonb),
    'module_adoption', coalesce((select jsonb_agg(x order by x.sort_order) from (
      select m.key, m.name, m.sort_order,
        (select count(*) from public.organization_module_activations a where a.module_key = m.key and a.is_active) as active_organizations
      from public.modules m where m.category <> 'system') x), '[]'::jsonb),
    'engagement', coalesce((select jsonb_agg(x order by x.records_30d desc, x.active_users desc, x.id) from (
      select o.id, o.name,
        (select count(*) from public.organization_memberships mm where mm.organization_id = o.id and mm.status = 'active') as active_users,
        (select count(*) from public.leads l where l.organization_id = o.id and l.created_at > now() - interval '30 days')
          + (select count(*) from public.deals d where d.organization_id = o.id and d.created_at > now() - interval '30 days')
          + (select count(*) from public.activities a where a.organization_id = o.id and a.created_at > now() - interval '30 days') as records_30d,
        o.storage_used_bytes
      from public.organizations o where o.status = 'active' order by records_30d desc, active_users desc, o.id limit 15) x), '[]'::jsonb),
    'churn_risk', coalesce((select jsonb_agg(x) from (
      select o.id, o.name, s.status, s.current_period_end,
        case when s.status = 'grace' then 'In grace period'
             when s.status = 'trialing' and s.trial_ends_at between now() and now() + interval '5 days' then 'Trial ending'
             when exists (select 1 from public.billing_invoices i where i.organization_id = o.id and i.status = 'overdue') then 'Overdue invoice'
             else 'Low activity' end as indicator
      from public.organizations o join public.subscriptions s on s.organization_id = o.id and s.status in ('trialing', 'active', 'grace')
      where s.status = 'grace'
         or (s.status = 'trialing' and s.trial_ends_at between now() and now() + interval '5 days')
         or exists (select 1 from public.billing_invoices i where i.organization_id = o.id and i.status = 'overdue')
         or (o.created_at <= now() - interval '14 days'
             and not exists (select 1 from public.activities a where a.organization_id = o.id and a.created_at > now() - interval '14 days'))
      order by case when s.status = 'grace' then 0 else 1 end, s.current_period_end nulls last, o.id, s.id
      limit 25) x), '[]'::jsonb)
  );
end;
$$;

revoke execute on function public.platform_dashboard(timestamptz, timestamptz), public.platform_analytics(integer) from public, anon;
grant execute on function public.platform_dashboard(timestamptz, timestamptz), public.platform_analytics(integer) to authenticated;

commit;
