-- AJIX CRM — 1000 Session context, dashboards, reports, search and timeline.
-- CRM metrics are SECURITY INVOKER so Row Level Security limits every number
-- to the records the current user is allowed to see.

create or replace function public.my_access_summary()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'user_id', u.id,
    'email', u.email,
    'full_name', p.full_name,
    'locale', p.locale,
    'theme', p.theme,
    'aal', coalesce((select auth.jwt()) ->> 'aal', 'aal1'),
    'platform', (
      select jsonb_build_object('role_key', r.key, 'role_name', r.name, 'status', pu.status, 'mfa_required', pu.mfa_required,
        'permissions', coalesce((select jsonb_agg(rp.permission_key) from public.platform_role_permissions rp where rp.role_id = r.id), '[]'::jsonb))
      from public.platform_users pu join public.platform_roles r on r.id = pu.role_id
      where pu.user_id = u.id
    ),
    'organizations', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', o.id, 'name', o.name, 'slug', o.slug, 'status', o.status, 'role_name', r.name,
        'membership_status', m.status, 'access_level', private.org_access_level(o.id)
      ) order by o.name)
      from public.organization_memberships m
      join public.organizations o on o.id = m.organization_id
      join public.organization_roles r on r.id = m.role_id
      where m.user_id = u.id and m.status <> 'invited'
    ), '[]'::jsonb)
  )
  from auth.users u
  left join public.profiles p on p.id = u.id
  where u.id = (select auth.uid())
$$;

create or replace function public.get_workspace_context(p_org uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_level text := private.org_access_level(p_org);
  v_m public.organization_memberships%rowtype;
  v_role public.organization_roles%rowtype;
  v_org public.organizations%rowtype;
  v_sub jsonb;
begin
  select * into v_m from public.organization_memberships m where m.organization_id = p_org and m.user_id = (select auth.uid());
  select * into v_org from public.organizations o where o.id = p_org;
  if v_m.id is null or v_org.id is null then
    return jsonb_build_object('access_level', 'none', 'reason', 'not_member');
  end if;
  if v_level = 'none' then
    return jsonb_build_object('access_level', 'none',
      'reason', case when v_m.status <> 'active' then 'membership_' || v_m.status
                     when v_org.status in ('suspended', 'archived') then 'organization_' || v_org.status
                     else 'subscription_inactive' end,
      'organization', jsonb_build_object('id', v_org.id, 'name', v_org.name));
  end if;
  select * into v_role from public.organization_roles r where r.id = v_m.role_id;

  select jsonb_build_object(
    'status', s.status, 'billing_cycle', s.billing_cycle, 'trial_ends_at', s.trial_ends_at, 'current_period_end', s.current_period_end,
    'grace_ends_at', s.grace_ends_at, 'user_limit', s.user_limit, 'storage_limit_mb', s.storage_limit_mb,
    'package_name', pk.name, 'package_version', pv.version,
    'seats_used', (select count(*) from public.organization_memberships mm where mm.organization_id = p_org and mm.status = 'active'))
  into v_sub
  from public.subscriptions s
  join public.package_versions pv on pv.id = s.package_version_id
  join public.packages pk on pk.id = pv.package_id
  where s.organization_id = p_org
  order by (s.status in ('trialing', 'active', 'grace', 'suspended')) desc, s.created_at desc
  limit 1;

  return jsonb_build_object(
    'access_level', v_level,
    'organization', jsonb_build_object('id', v_org.id, 'name', v_org.name, 'slug', v_org.slug, 'status', v_org.status,
      'timezone', v_org.timezone, 'currency', v_org.currency, 'default_locale', v_org.default_locale, 'branding', v_org.branding,
      'country', v_org.country, 'storage_used_bytes', v_org.storage_used_bytes),
    'membership', jsonb_build_object('id', v_m.id, 'team_id', v_m.team_id, 'department_id', v_m.department_id, 'job_title', v_m.job_title),
    'role', jsonb_build_object('id', v_role.id, 'key', v_role.key, 'name', v_role.name, 'is_superuser', v_role.is_superuser, 'rank', v_role.rank),
    'permissions', case when v_role.is_superuser then
        (select jsonb_object_agg(p.key, 'all') from public.permissions p)
      else coalesce((select jsonb_object_agg(rp.permission_key, rp.scope) from public.role_permissions rp where rp.role_id = v_role.id), '{}'::jsonb) end,
    'field_permissions', coalesce((select jsonb_agg(jsonb_build_object('entity', f.entity, 'field', f.field, 'access', f.access))
      from public.field_permissions f where f.role_id = v_role.id and not v_role.is_superuser), '[]'::jsonb),
    'modules', coalesce((select jsonb_agg(m.key order by m.sort_order) from public.modules m where private.module_enabled(p_org, m.key)), '[]'::jsonb),
    'settings', (select to_jsonb(s) - 'organization_id' from public.organization_settings s where s.organization_id = p_org),
    'subscription', v_sub
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- Customer dashboard (SECURITY INVOKER → RLS-scoped)
-- ---------------------------------------------------------------------------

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
  select jsonb_build_object(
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
  )
$$;

-- ---------------------------------------------------------------------------
-- Reports (SECURITY INVOKER → RLS-scoped)
-- ---------------------------------------------------------------------------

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

-- ---------------------------------------------------------------------------
-- Search and record timeline
-- ---------------------------------------------------------------------------

create or replace function public.global_search(p_org uuid, p_query text)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  with q as (select '%' || replace(replace(replace(btrim(p_query), '\', '\\'), '%', '\%'), '_', '\_') || '%' as pattern)
  select jsonb_build_object(
    'leads', coalesce((select jsonb_agg(x) from (
      select l.id, l.full_name as label, coalesce(l.company_name, l.email::text, l.phone) as sublabel from public.leads l, q
      where l.organization_id = p_org and l.deleted_at is null
        and (l.full_name ilike q.pattern or l.email::text ilike q.pattern or l.phone ilike q.pattern or l.company_name ilike q.pattern)
      order by l.updated_at desc limit 5) x), '[]'::jsonb),
    'contacts', coalesce((select jsonb_agg(x) from (
      select c.id, c.full_name as label, coalesce(c.email::text, c.phone) as sublabel from public.contacts c, q
      where c.organization_id = p_org and c.deleted_at is null
        and (c.full_name ilike q.pattern or c.email::text ilike q.pattern or c.phone ilike q.pattern)
      order by c.updated_at desc limit 5) x), '[]'::jsonb),
    'companies', coalesce((select jsonb_agg(x) from (
      select c.id, c.name as label, c.industry as sublabel from public.companies c, q
      where c.organization_id = p_org and c.deleted_at is null and c.name ilike q.pattern
      order by c.updated_at desc limit 5) x), '[]'::jsonb),
    'deals', coalesce((select jsonb_agg(x) from (
      select d.id, d.name as label, d.status as sublabel from public.deals d, q
      where d.organization_id = p_org and d.deleted_at is null and d.name ilike q.pattern
      order by d.updated_at desc limit 5) x), '[]'::jsonb),
    'quotations', coalesce((select jsonb_agg(x) from (
      select qq.id, qq.quote_number as label, qq.title as sublabel from public.quotations qq, q
      where qq.organization_id = p_org and qq.deleted_at is null and (qq.quote_number ilike q.pattern or qq.title ilike q.pattern)
      order by qq.updated_at desc limit 5) x), '[]'::jsonb)
  )
  where char_length(btrim(p_query)) >= 2
$$;

-- Change history for one record, returned only when the caller can read it.
create or replace function private.record_change_history(p_entity text, p_id uuid)
returns table (at timestamptz, action text, actor_id uuid, changes jsonb, summary text)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_org uuid;
  v_owner uuid;
  v_module text;
begin
  if p_entity = 'leads' then select organization_id, owner_id into v_org, v_owner from public.leads where id = p_id; v_module := 'leads';
  elsif p_entity = 'contacts' then select organization_id, owner_id into v_org, v_owner from public.contacts where id = p_id; v_module := 'contacts';
  elsif p_entity = 'companies' then select organization_id, owner_id into v_org, v_owner from public.companies where id = p_id; v_module := 'companies';
  elsif p_entity = 'deals' then select organization_id, owner_id into v_org, v_owner from public.deals where id = p_id; v_module := 'deals';
  elsif p_entity = 'quotations' then select organization_id, owner_id into v_org, v_owner from public.quotations where id = p_id; v_module := 'quotations';
  else return; end if;
  if v_org is null or not (private.crm_can(v_org, v_module, v_module || '.read', v_owner, false) or private.has_support_access(v_org, v_module)) then
    return;
  end if;
  return query
    select a.created_at, a.action, a.actor_id, a.changes, a.summary from public.audit_logs a
    where a.entity_type = p_entity and a.entity_id = p_id
    order by a.created_at desc limit 100;
end;
$$;

create or replace function public.record_timeline(p_entity text, p_id uuid)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select coalesce(jsonb_agg(x order by x.at desc), '[]'::jsonb) from (
    select 'activity' as kind, a.id, coalesce(a.completed_at, a.start_at, a.due_at, a.created_at) as at, a.type as subtype,
           a.subject as title, a.description as body, a.status, a.owner_id as actor_id, null::jsonb as changes
    from public.activities a
    where a.deleted_at is null and (
      (p_entity = 'leads' and a.lead_id = p_id) or (p_entity = 'contacts' and a.contact_id = p_id)
      or (p_entity = 'companies' and a.company_id = p_id) or (p_entity = 'deals' and a.deal_id = p_id)
      or (p_entity = 'quotations' and a.quotation_id = p_id))
    union all
    select 'note', n.id, n.created_at, null, null, n.body, null, n.owner_id, null
    from public.notes n
    where n.deleted_at is null and (
      (p_entity = 'leads' and n.lead_id = p_id) or (p_entity = 'contacts' and n.contact_id = p_id)
      or (p_entity = 'companies' and n.company_id = p_id) or (p_entity = 'deals' and n.deal_id = p_id)
      or (p_entity = 'quotations' and n.quotation_id = p_id))
    union all
    select 'stage', h.id, h.changed_at, h.to_status, st.name, fs.name, h.to_status, h.changed_by, null
    from public.deal_stage_history h
    join public.pipeline_stages st on st.id = h.to_stage_id
    left join public.pipeline_stages fs on fs.id = h.from_stage_id
    where p_entity = 'deals' and h.deal_id = p_id
    union all
    select 'change', null, c.at, c.action, c.summary, null, null, c.actor_id, c.changes
    from private.record_change_history(p_entity, p_id) c
    union all
    select 'email', e.id, e.created_at, e.status, e.subject, e.body_preview, e.status, e.sent_by, null
    from public.email_logs e
    where (p_entity = 'leads' and e.lead_id = p_id) or (p_entity = 'contacts' and e.contact_id = p_id)
       or (p_entity = 'deals' and e.deal_id = p_id) or (p_entity = 'quotations' and e.quotation_id = p_id)
  ) x
$$;

-- ---------------------------------------------------------------------------
-- Platform dashboard and analytics (permission-checked SECURITY DEFINER)
-- ---------------------------------------------------------------------------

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
      select status::text, count(*) n from public.subscriptions group by status) x), '{}'::jsonb),
    'packages', coalesce((select jsonb_agg(x order by x.count desc) from (
      select pk.name, count(*) as count from public.subscriptions s
      join public.package_versions pv on pv.id = s.package_version_id join public.packages pk on pk.id = pv.package_id
      where s.status in ('trialing', 'active', 'grace') group by pk.name) x), '[]'::jsonb),
    'revenue', jsonb_build_object(
      'mrr', (select coalesce(round(sum(case when s.billing_cycle = 'annual' then s.price / 12 else s.price end), 2), 0)
              from public.subscriptions s where s.status in ('active', 'grace')),
      'arr', (select coalesce(round(sum(case when s.billing_cycle = 'annual' then s.price else s.price * 12 end), 2), 0)
              from public.subscriptions s where s.status in ('active', 'grace')),
      'collected_in_period', (select coalesce(sum(p.amount), 0) from public.billing_payments p where p.paid_on between p_from::date and p_to::date),
      'invoiced_in_period', (select coalesce(sum(i.total), 0) from public.billing_invoices i where i.status not in ('draft', 'void') and i.issue_date between p_from::date and p_to::date),
      'outstanding', (select coalesce(sum(i.balance_due), 0) from public.billing_invoices i where i.status in ('issued', 'partially_paid', 'overdue')),
      'overdue', (select coalesce(sum(i.balance_due), 0) from public.billing_invoices i where i.status = 'overdue')),
    'renewals', coalesce((select jsonb_agg(x order by x.current_period_end) from (
      select s.organization_id, o.name, s.status, s.current_period_end, s.price, s.billing_cycle
      from public.subscriptions s join public.organizations o on o.id = s.organization_id
      where s.status in ('active', 'trialing', 'grace') and s.current_period_end between now() and now() + interval '30 days'
      limit 10) x), '[]'::jsonb),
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
    'recent_actions', coalesce((select jsonb_agg(x) from (
      select a.id, a.created_at, a.action, a.summary, a.organization_id, coalesce(p.full_name, p.email::text) as actor
      from public.audit_logs a left join public.profiles p on p.id = a.actor_id
      where a.scope = 'platform' order by a.created_at desc limit 10) x), '[]'::jsonb)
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
        (select coalesce(sum(p.amount), 0) from public.billing_payments p where date_trunc('month', p.paid_on) = m) as collected,
        (select coalesce(sum(i.total), 0) from public.billing_invoices i where i.status not in ('draft', 'void') and date_trunc('month', i.issue_date) = m) as invoiced,
        (select count(*) from public.subscription_history h where h.event in ('cancel', 'grace_expired') and date_trunc('month', h.created_at) = m) as churn_events,
        (select count(*) from public.subscription_history h where h.event = 'renew' and date_trunc('month', h.created_at) = m) as renewals,
        (select count(*) from public.subscription_history h where h.event = 'period_ended' and date_trunc('month', h.created_at) = m) as periods_ended,
        (select count(*) from public.organization_memberships mm where date_trunc('month', mm.joined_at) = m) as users_joined
      from generate_series(date_trunc('month', now()) - make_interval(months => greatest(1, least(p_months, 36)) - 1), date_trunc('month', now()), interval '1 month') m) x), '[]'::jsonb),
    'module_adoption', coalesce((select jsonb_agg(x order by x.sort_order) from (
      select m.key, m.name, m.sort_order,
        (select count(*) from public.organization_module_activations a where a.module_key = m.key and a.is_active) as active_organizations
      from public.modules m where m.category <> 'system') x), '[]'::jsonb),
    'engagement', coalesce((select jsonb_agg(x order by x.records_30d desc) from (
      select o.id, o.name,
        (select count(*) from public.organization_memberships mm where mm.organization_id = o.id and mm.status = 'active') as active_users,
        (select count(*) from public.leads l where l.organization_id = o.id and l.created_at > now() - interval '30 days')
          + (select count(*) from public.deals d where d.organization_id = o.id and d.created_at > now() - interval '30 days')
          + (select count(*) from public.activities a where a.organization_id = o.id and a.created_at > now() - interval '30 days') as records_30d,
        o.storage_used_bytes
      from public.organizations o where o.status = 'active' limit 50) x), '[]'::jsonb),
    'churn_risk', coalesce((select jsonb_agg(x) from (
      select o.id, o.name, s.status, s.current_period_end,
        case when s.status = 'grace' then 'In grace period'
             when s.status = 'trialing' and s.trial_ends_at < now() + interval '5 days' then 'Trial ending'
             when exists (select 1 from public.billing_invoices i where i.organization_id = o.id and i.status = 'overdue') then 'Overdue invoice'
             else 'Low activity' end as indicator
      from public.organizations o join public.subscriptions s on s.organization_id = o.id and s.status in ('trialing', 'active', 'grace')
      where s.status = 'grace'
         or (s.status = 'trialing' and s.trial_ends_at < now() + interval '5 days')
         or exists (select 1 from public.billing_invoices i where i.organization_id = o.id and i.status = 'overdue')
         or not exists (select 1 from public.activities a where a.organization_id = o.id and a.created_at > now() - interval '14 days')
      limit 25) x), '[]'::jsonb)
  );
end;
$$;

grant execute on all functions in schema public to authenticated;
revoke execute on function public.hit_rate_limit(text, int, int) from authenticated;
revoke execute on function public.enqueue_job(text, jsonb, uuid, timestamptz, text) from authenticated;
revoke execute on function public.claim_jobs(text, int) from authenticated;
revoke execute on function public.complete_job(uuid, boolean, text) from authenticated;
revoke execute on function public.run_maintenance() from authenticated;
revoke execute on all functions in schema public from public, anon;
grant execute on function public.get_invitation(text) to anon;
