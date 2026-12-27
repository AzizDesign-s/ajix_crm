-- Monetary dashboard values are comparable only within the current workspace currency. Counts stay record-scoped across currencies.
create or replace function public.crm_dashboard(p_org uuid, p_from timestamptz, p_to timestamptz)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with
  org_currency as (select currency from public.organizations where id=p_org),
  l as (select l.*, s.category from public.leads l join public.lead_statuses s on s.id = l.status_id
        where l.organization_id = p_org and l.deleted_at is null and private.crm_can(p_org,'leads','leads.read',l.owner_id,false)),
  d as (select d.*, st.probability as stage_probability, st.name as stage_name, st.sort_order as stage_order
        from public.deals d join public.pipeline_stages st on st.id = d.stage_id
        where d.organization_id = p_org and d.deleted_at is null and private.crm_can(p_org,'deals','deals.read',d.owner_id,false)),
  q as (select * from public.quotations q where q.organization_id = p_org and q.deleted_at is null and (private.crm_can(p_org,'quotations','quotations.read',q.owner_id,false) or private.crm_can(p_org,'quotations','quotations.approve',q.owner_id,false))),
  a as (select * from public.activities a where a.organization_id = p_org and a.deleted_at is null and private.crm_can(p_org,'activities','activities.read',a.owner_id,false))
  select private.workspace_dashboard_field_projection(p_org,jsonb_build_object(
    'leads', jsonb_build_object(
      'total', (select count(*) from l where archived_at is null),
      'new', (select count(*) from l where created_at between p_from and p_to),
      'qualified', (select count(*) from l where category = 'qualified' and archived_at is null),
      'converted_in_period', (select count(*) from l where converted_at between p_from and p_to),
      'cohort_size', (select count(*) from l where created_at between p_from and p_to),
      'cohort_converted', (select count(*) from l where created_at between p_from and p_to and converted_at is not null)
    ),
    'deals', jsonb_build_object(
      'active', (select count(*) from d where status = 'open'),
      'won', (select count(*) from d where status = 'won' and won_at between p_from and p_to),
      'lost', (select count(*) from d where status = 'lost' and lost_at between p_from and p_to),
      'won_value', (select coalesce(sum(value), 0) from d where status = 'won' and won_at between p_from and p_to and currency=(select currency from org_currency)),
      'pipeline_value', (select coalesce(sum(value), 0) from d where status = 'open' and currency=(select currency from org_currency)),
      'weighted_value', (select coalesce(round(sum(value * coalesce(probability, stage_probability) / 100.0), 2), 0) from d where status = 'open' and currency=(select currency from org_currency))
    ),
    'quotations', jsonb_build_object(
      'pending_approval', (select count(*) from q where internal_status = 'pending_approval'),
      'awaiting_customer', (select count(*) from q where customer_status = 'sent'),
      'accepted_in_period', (select count(*) from q where customer_status = 'accepted' and responded_at between p_from and p_to)
    ),
    'activities', jsonb_build_object(
      'upcoming', (select count(*) from a where owner_id = (select auth.uid()) and status in ('open', 'in_progress')
                   and coalesce(due_at, start_at) between now() and now() + interval '7 days'),
      'overdue', (select count(*) from a where owner_id = (select auth.uid()) and status in ('open', 'in_progress') and due_at < now()),
      'upcoming_list', coalesce((select jsonb_agg(x) from (
        select id, type, subject, coalesce(due_at, start_at) as at, priority, status, lead_id, contact_id, deal_id
        from a where owner_id = (select auth.uid()) and status in ('open', 'in_progress')
        order by coalesce(due_at, start_at) nulls last limit 8) x), '[]'::jsonb)
    ),
    'leads_by_status', coalesce((select jsonb_agg(x order by x.sort_order) from (
      select s.name, s.color, s.sort_order, count(l.id) as count
      from public.lead_statuses s left join l on l.status_id = s.id and l.archived_at is null
      where s.organization_id = p_org and s.is_active group by s.id) x), '[]'::jsonb),
    'lead_sources', coalesce((select jsonb_agg(x order by x.count desc) from (
      select coalesce(src.name, 'Unspecified') as name, count(*) as count, count(*) filter (where l.converted_at is not null) as converted
      from l left join public.lead_sources src on src.id = l.source_id
      where l.created_at between p_from and p_to group by src.name) x), '[]'::jsonb),
    'pipeline_by_stage', coalesce((select jsonb_agg(x order by x.sort_order) from (
      select st.name, st.sort_order, st.color, count(d.id) as count, coalesce(sum(d.value) filter(where d.currency=(select currency from org_currency)), 0) as value
      from public.pipeline_stages st
      join public.pipelines p on p.id = st.pipeline_id and p.is_default
      left join d on d.stage_id = st.id and d.status = 'open'
      where st.organization_id = p_org and st.kind = 'open' group by st.id) x), '[]'::jsonb),
    'leaderboard', coalesce((select jsonb_agg(x order by x.won_value desc) from (
      select d.owner_id, coalesce(pr.full_name, 'Unassigned') as name, count(*) as won_count, coalesce(sum(d.value) filter(where d.currency=(select currency from org_currency)),0) as won_value
      from d left join public.profiles pr on pr.id = d.owner_id
      where d.status = 'won' and d.won_at between p_from and p_to
      group by d.owner_id, pr.full_name limit 10) x), '[]'::jsonb),
    'won_trend', coalesce((select jsonb_agg(x order by x.month) from (
      select to_char(date_trunc('month', won_at), 'YYYY-MM') as month, coalesce(sum(value) filter(where currency=(select currency from org_currency)),0) as value, count(*) as count
      from d where status = 'won' and won_at >= date_trunc('month', now()) - interval '5 months'
      group by 1) x), '[]'::jsonb),
    'recent', coalesce((select jsonb_agg(x order by x.at desc) from (
      (select 'lead' as type, id, full_name as label, created_at as at from l order by created_at desc limit 5)
      union all
      (select 'deal', id, name, updated_at from d order by updated_at desc limit 5)
      union all
      (select 'quotation', id, quote_number || ' · ' || title, updated_at from q order by updated_at desc limit 5)
    ) x limit 10), '[]'::jsonb)
  ) ) where private.crm_allowed(p_org,'dashboard','dashboard.read',false) and private.org_access_level(p_org) in ('read','write')
$$;
