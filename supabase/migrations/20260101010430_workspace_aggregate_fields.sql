-- Preserve SECURITY INVOKER/RLS on existing dashboard and reports while protecting aggregate inference.
create function private.workspace_field_visible(p_org uuid,p_entity text,p_field text)
returns boolean language sql stable security definer set search_path='' as $$
 select coalesce((
   select private.workspace_remove_hidden_projection(p_org,r.id,p_entity,r.is_superuser,jsonb_build_object(p_field,true)) ? p_field
   from public.organization_memberships m join public.organization_roles r on r.id=m.role_id and r.organization_id=m.organization_id
   where m.organization_id=p_org and m.user_id=(select auth.uid()) and m.status='active' and m.license_key='full'
     and private.org_access_level(p_org) in ('read','write')
 ),false);
$$;
revoke all on function private.workspace_field_visible(uuid,text,text) from public,anon,authenticated,service_role;
grant execute on function private.workspace_field_visible(uuid,text,text) to authenticated;

create function private.workspace_dashboard_field_projection(p_org uuid,p_data jsonb)
returns jsonb language plpgsql stable security invoker set search_path='' as $$
declare
  v_data jsonb := p_data;
  v_value boolean := private.workspace_field_visible(p_org,'deal','value');
  v_probability boolean := private.workspace_field_visible(p_org,'deal','probability');
  v_owner boolean := private.workspace_field_visible(p_org,'deal','owner_id');
begin
  if not v_value then
    v_data := jsonb_set(v_data,'{deals}',(v_data->'deals') - array['won_value','pipeline_value','weighted_value']);
    v_data := jsonb_set(v_data,'{pipeline_by_stage}',coalesce((select jsonb_agg(x - 'value') from jsonb_array_elements(v_data->'pipeline_by_stage') x),'[]'::jsonb));
    v_data := jsonb_set(v_data,'{won_trend}','[]'::jsonb);
  elsif not v_probability then
    v_data := jsonb_set(v_data,'{deals}',(v_data->'deals') - 'weighted_value');
  end if;
  if not v_value or not v_owner then v_data := jsonb_set(v_data,'{leaderboard}','[]'::jsonb); end if;
  -- A generated name cannot be displayed if any component is hidden.
  v_data := jsonb_set(v_data,'{recent}',coalesce((select jsonb_agg(x) from jsonb_array_elements(v_data->'recent') x where
    (x->>'type'='lead' and private.workspace_field_visible(p_org,'lead','full_name'))
    or (x->>'type'='deal' and private.workspace_field_visible(p_org,'deal','name'))
    or (x->>'type'='quotation' and private.workspace_field_visible(p_org,'quotation','quote_number') and private.workspace_field_visible(p_org,'quotation','title'))
  ),'[]'::jsonb));
  return v_data;
end; $$;
revoke all on function private.workspace_dashboard_field_projection(uuid,jsonb) from public,anon,authenticated,service_role;
grant execute on function private.workspace_dashboard_field_projection(uuid,jsonb) to authenticated;

create or replace function public.crm_dashboard(p_org uuid, p_from timestamptz, p_to timestamptz)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  with
  l as (select l.*, s.category from public.leads l join public.lead_statuses s on s.id = l.status_id
        where l.organization_id = p_org and l.deleted_at is null),
  d as (select d.*, st.probability as stage_probability, st.name as stage_name, st.sort_order as stage_order
        from public.deals d join public.pipeline_stages st on st.id = d.stage_id
        where d.organization_id = p_org and d.deleted_at is null),
  q as (select * from public.quotations q where q.organization_id = p_org and q.deleted_at is null),
  a as (select * from public.activities a where a.organization_id = p_org and a.deleted_at is null)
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
      'won_value', (select coalesce(sum(value), 0) from d where status = 'won' and won_at between p_from and p_to),
      'pipeline_value', (select coalesce(sum(value), 0) from d where status = 'open'),
      'weighted_value', (select coalesce(round(sum(value * coalesce(probability, stage_probability) / 100.0), 2), 0) from d where status = 'open')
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
      select st.name, st.sort_order, st.color, count(d.id) as count, coalesce(sum(d.value), 0) as value
      from public.pipeline_stages st
      join public.pipelines p on p.id = st.pipeline_id and p.is_default
      left join d on d.stage_id = st.id and d.status = 'open'
      where st.organization_id = p_org and st.kind = 'open' group by st.id) x), '[]'::jsonb),
    'leaderboard', coalesce((select jsonb_agg(x order by x.won_value desc) from (
      select d.owner_id, coalesce(pr.full_name, pr.email::text) as name, count(*) as won_count, sum(d.value) as won_value
      from d left join public.profiles pr on pr.id = d.owner_id
      where d.status = 'won' and d.won_at between p_from and p_to
      group by d.owner_id, pr.full_name, pr.email limit 10) x), '[]'::jsonb),
    'won_trend', coalesce((select jsonb_agg(x order by x.month) from (
      select to_char(date_trunc('month', won_at), 'YYYY-MM') as month, sum(value) as value, count(*) as count
      from d where status = 'won' and won_at >= date_trunc('month', now()) - interval '5 months'
      group by 1) x), '[]'::jsonb),
    'recent', coalesce((select jsonb_agg(x order by x.at desc) from (
      (select 'lead' as type, id, full_name as label, created_at as at from l order by created_at desc limit 5)
      union all
      (select 'deal', id, name, updated_at from d order by updated_at desc limit 5)
      union all
      (select 'quotation', id, quote_number || ' · ' || title, updated_at from q order by updated_at desc limit 5)
    ) x limit 10), '[]'::jsonb)
  ) )
$$;

create or replace function public.crm_report(p_org uuid, p_report text, p_from timestamptz, p_to timestamptz, p_filters jsonb default '{}'::jsonb)
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_owner uuid := (p_filters ->> 'owner_id')::uuid;
  v_pipeline uuid := (p_filters ->> 'pipeline_id')::uuid;
  v_source uuid := (p_filters ->> 'source_id')::uuid;
  v_rows jsonb;
begin
  if not private.has_permission(p_org, 'reports.read') or not private.module_enabled(p_org, 'reports') then
    perform private.forbid('You do not have access to reports.');
  end if;

  if p_report in ('pipeline','won_lost','sales_performance','forecast','team_performance')
    and not private.workspace_field_visible(p_org,'deal','value') then
    perform private.forbid('Your role cannot view monetary reports.');
  end if;
  if p_report in ('pipeline','forecast') and not private.workspace_field_visible(p_org,'deal','probability') then
    perform private.forbid('Your role cannot view probability-based reports.');
  end if;
  if ((p_report in ('sales_performance','team_performance')) or
     (v_owner is not null and p_report in ('pipeline','won_lost','forecast'))) and not private.workspace_field_visible(p_org,'deal','owner_id') then
    perform private.forbid('Your role cannot view owner-level reports.');
  end if;
  if ((p_report='team_performance') or (v_owner is not null and p_report in ('leads_by_status','lead_sources','conversion')))
    and not private.workspace_field_visible(p_org,'lead','owner_id') then
    perform private.forbid('Your role cannot view owner-level reports.');
  end if;
  if p_report = 'leads_by_status' then
    select coalesce(jsonb_agg(x order by x.sort_order), '[]') into v_rows from (
      select s.name as label, s.sort_order, count(l.id) as count
      from public.lead_statuses s
      left join public.leads l on l.status_id = s.id and l.deleted_at is null and l.created_at between p_from and p_to
        and (v_owner is null or l.owner_id = v_owner) and (v_source is null or l.source_id = v_source)
      where s.organization_id = p_org group by s.id) x;
  elsif p_report = 'lead_sources' then
    select coalesce(jsonb_agg(x order by x.count desc), '[]') into v_rows from (
      select coalesce(src.name, 'Unspecified') as label, count(*) as count,
             count(*) filter (where l.converted_at is not null) as converted,
             round(100.0 * count(*) filter (where l.converted_at is not null) / nullif(count(*), 0), 1) as conversion_rate
      from public.leads l left join public.lead_sources src on src.id = l.source_id
      where l.organization_id = p_org and l.deleted_at is null and l.created_at between p_from and p_to
        and (v_owner is null or l.owner_id = v_owner)
      group by src.name) x;
  elsif p_report = 'conversion' then
    select coalesce(jsonb_agg(x order by x.label), '[]') into v_rows from (
      select to_char(date_trunc('month', l.created_at), 'YYYY-MM') as label, count(*) as created,
             count(*) filter (where l.converted_at is not null) as converted,
             round(100.0 * count(*) filter (where l.converted_at is not null) / nullif(count(*), 0), 1) as conversion_rate
      from public.leads l
      where l.organization_id = p_org and l.deleted_at is null and l.created_at between p_from and p_to
        and (v_owner is null or l.owner_id = v_owner) and (v_source is null or l.source_id = v_source)
      group by 1) x;
  elsif p_report = 'pipeline' then
    select coalesce(jsonb_agg(x order by x.sort_order), '[]') into v_rows from (
      select st.name as label, st.sort_order, st.probability, count(d.id) as count, coalesce(sum(d.value), 0) as value,
             coalesce(round(sum(d.value * coalesce(d.probability, st.probability) / 100.0), 2), 0) as weighted_value,
             round(avg(extract(epoch from now() - d.stage_entered_at) / 86400.0)::numeric, 1) as avg_days_in_stage
      from public.pipeline_stages st
      left join public.deals d on d.stage_id = st.id and d.deleted_at is null and d.status = 'open' and (v_owner is null or d.owner_id = v_owner)
      where st.organization_id = p_org and st.kind = 'open'
        and st.pipeline_id = coalesce(v_pipeline, (select p.id from public.pipelines p where p.organization_id = p_org and p.is_default))
      group by st.id) x;
  elsif p_report = 'won_lost' then
    select coalesce(jsonb_agg(x), '[]') into v_rows from (
      select d.status as outcome, coalesce(d.lost_reason, '—') as label, count(*) as count, coalesce(sum(d.value), 0) as value
      from public.deals d
      where d.organization_id = p_org and d.deleted_at is null and d.status in ('won', 'lost')
        and coalesce(d.won_at, d.lost_at) between p_from and p_to and (v_owner is null or d.owner_id = v_owner)
        and (v_pipeline is null or d.pipeline_id = v_pipeline)
      group by d.status, d.lost_reason order by d.status desc, count(*) desc) x;
  elsif p_report = 'sales_performance' then
    select coalesce(jsonb_agg(x order by x.won_value desc), '[]') into v_rows from (
      select coalesce(pr.full_name, pr.email::text, 'Unassigned') as label,
             count(*) filter (where d.status = 'won') as won_count,
             coalesce(sum(d.value) filter (where d.status = 'won'), 0) as won_value,
             count(*) filter (where d.status = 'lost') as lost_count,
             round(100.0 * count(*) filter (where d.status = 'won') / nullif(count(*) filter (where d.status in ('won', 'lost')), 0), 1) as win_rate,
             round(avg(extract(epoch from (d.won_at - d.created_at)) / 86400.0) filter (where d.status = 'won')::numeric, 1) as avg_days_to_win
      from public.deals d left join public.profiles pr on pr.id = d.owner_id
      where d.organization_id = p_org and d.deleted_at is null and d.status in ('won', 'lost')
        and coalesce(d.won_at, d.lost_at) between p_from and p_to
        and (v_pipeline is null or d.pipeline_id = v_pipeline)
      group by pr.full_name, pr.email) x;
  elsif p_report = 'forecast' then
    select coalesce(jsonb_agg(x order by x.label), '[]') into v_rows from (
      select coalesce(to_char(date_trunc('month', d.expected_close_date), 'YYYY-MM'), 'No date') as label,
             count(*) as count, coalesce(sum(d.value), 0) as value,
             coalesce(round(sum(d.value * coalesce(d.probability, st.probability) / 100.0), 2), 0) as weighted_value
      from public.deals d join public.pipeline_stages st on st.id = d.stage_id
      where d.organization_id = p_org and d.deleted_at is null and d.status = 'open'
        and (v_owner is null or d.owner_id = v_owner) and (v_pipeline is null or d.pipeline_id = v_pipeline)
      group by 1) x;
  elsif p_report = 'quotations' then
    select coalesce(jsonb_agg(x), '[]') into v_rows from (
      select q.internal_status, q.customer_status, count(*) as count, coalesce(sum(v.total), 0) as value
      from public.quotations q join public.quotation_versions v on v.id = q.current_version_id
      where q.organization_id = p_org and q.deleted_at is null and q.created_at between p_from and p_to
        and (v_owner is null or q.owner_id = v_owner)
      group by q.internal_status, q.customer_status order by count(*) desc) x;
  elsif p_report = 'activities' then
    select coalesce(jsonb_agg(x), '[]') into v_rows from (
      select a.type as label, count(*) as total,
             count(*) filter (where a.status = 'completed') as completed,
             count(*) filter (where a.status in ('open', 'in_progress') and a.due_at < now()) as overdue
      from public.activities a
      where a.organization_id = p_org and a.deleted_at is null and a.created_at between p_from and p_to
        and (v_owner is null or a.owner_id = v_owner)
      group by a.type order by count(*) desc) x;
  elsif p_report = 'team_performance' then
    select coalesce(jsonb_agg(x order by x.label), '[]') into v_rows from (
      select coalesce(pr.full_name, pr.email::text) as label,
             (select count(*) from public.leads l where l.organization_id = p_org and l.owner_id = m.user_id and l.deleted_at is null and l.created_at between p_from and p_to) as leads,
             (select count(*) from public.leads l where l.organization_id = p_org and l.owner_id = m.user_id and l.converted_at between p_from and p_to) as conversions,
             (select count(*) from public.activities a where a.organization_id = p_org and a.owner_id = m.user_id and a.completed_at between p_from and p_to) as activities_completed,
             (select count(*) from public.deals d where d.organization_id = p_org and d.owner_id = m.user_id and d.won_at between p_from and p_to) as deals_won,
             (select coalesce(sum(d.value), 0) from public.deals d where d.organization_id = p_org and d.owner_id = m.user_id and d.won_at between p_from and p_to) as won_value
      from public.organization_memberships m join public.profiles pr on pr.id = m.user_id
      where m.organization_id = p_org and m.status = 'active') x;
  else
    perform private.fail('Unknown report.');
  end if;
  return jsonb_build_object('report', p_report, 'rows', v_rows);
end;
$$;

