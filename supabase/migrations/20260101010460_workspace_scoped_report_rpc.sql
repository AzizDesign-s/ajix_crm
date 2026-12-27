-- Allow scoped report RPC reads on restrictive Data API projects; never grant raw tables.
create function private.workspace_report_row_visible(p_org uuid,p_module text,p_permission text,p_owner uuid)
returns boolean language sql stable security definer set search_path='' as $$
  select private.can_scope(p_org,'reports.read',p_owner)
    and (private.crm_can(p_org,p_module,p_permission,p_owner,false)
      or (p_module='quotations' and private.crm_can(p_org,'quotations','quotations.approve',p_owner,false)))
$$;
revoke all on function private.workspace_report_row_visible(uuid,text,text,uuid)
from public,anon,authenticated,service_role;

create or replace function public.crm_report(p_org uuid, p_report text, p_from timestamptz, p_to timestamptz, p_filters jsonb default '{}'::jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_owner uuid;
  v_pipeline uuid;
  v_source uuid;
  v_rows jsonb;
  v_currency char(3);
  v_filters jsonb := coalesce(p_filters,'{}'::jsonb);
begin
  if not private.crm_allowed(p_org,'reports','reports.read',false) or not exists(
    select 1 from public.organization_memberships m
    where m.organization_id=p_org and m.user_id=(select auth.uid()) and m.status='active' and m.license_key='full'
  ) then perform private.forbid('You do not have access to reports.'); end if;
  if p_from is null or p_to is null or not isfinite(p_from) or not isfinite(p_to)
    or p_to < p_from or p_to-p_from > interval '366 days' then
    raise exception 'Invalid reporting range.' using errcode='22023';
  end if;
  if jsonb_typeof(v_filters) <> 'object' or octet_length(v_filters::text)>400 then
    raise exception 'Invalid report filters.' using errcode='22023';
  end if;
  if exists(select 1 from jsonb_each(v_filters) f where f.key not in ('owner_id','pipeline_id','source_id')
    or (f.value <> 'null'::jsonb and (jsonb_typeof(f.value)<>'string' or (f.value#>>'{}') !~*
      '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'))) then
    raise exception 'Invalid report filters.' using errcode='22023';
  end if;
  v_owner := (v_filters->>'owner_id')::uuid;
  v_pipeline := (v_filters->>'pipeline_id')::uuid;
  v_source := (v_filters->>'source_id')::uuid;
  select country_org.currency into v_currency from public.organizations country_org where country_org.id=p_org;
  if p_report in ('pipeline','won_lost','sales_performance','forecast','team_performance')
    and (not private.workspace_field_visible(p_org,'deal','value') or not private.workspace_field_visible(p_org,'deal','currency')) then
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
  if p_report='quotations' and (not private.workspace_field_visible(p_org,'quotation','total')
      or not private.workspace_field_visible(p_org,'quotation','currency')
      or (v_owner is not null and not private.workspace_field_visible(p_org,'quotation','owner_id'))) then
    perform private.forbid('Your role cannot view this quotation report.');
  end if;
  if p_report = 'leads_by_status' then
    select coalesce(jsonb_agg(x order by x.sort_order), '[]') into v_rows from (
      select s.name as label, s.sort_order, count(l.id) as count
      from public.lead_statuses s
      left join (select source.* from public.leads source where source.organization_id=p_org and source.deleted_at is null and private.workspace_report_row_visible(p_org,'leads','leads.read',source.owner_id)) l on l.organization_id=s.organization_id and l.status_id = s.id and l.deleted_at is null and l.created_at between p_from and p_to
        and (v_owner is null or l.owner_id = v_owner) and (v_source is null or l.source_id = v_source)
      where s.organization_id = p_org group by s.id) x;
  elsif p_report = 'lead_sources' then
    select coalesce(jsonb_agg(x order by x.count desc), '[]') into v_rows from (
      select coalesce(src.name, 'Unspecified') as label, count(*) as count,
             count(*) filter (where l.converted_at is not null) as converted,
             round(100.0 * count(*) filter (where l.converted_at is not null) / nullif(count(*), 0), 1) as conversion_rate
      from (select source.* from public.leads source where source.organization_id=p_org and source.deleted_at is null and private.workspace_report_row_visible(p_org,'leads','leads.read',source.owner_id)) l left join public.lead_sources src on src.id = l.source_id and src.organization_id=l.organization_id
      where l.organization_id = p_org and l.deleted_at is null and l.created_at between p_from and p_to
        and (v_owner is null or l.owner_id = v_owner)
      group by src.name) x;
  elsif p_report = 'conversion' then
    select coalesce(jsonb_agg(x order by x.label), '[]') into v_rows from (
      select to_char(date_trunc('month', l.created_at), 'YYYY-MM') as label, count(*) as created,
             count(*) filter (where l.converted_at is not null) as converted,
             round(100.0 * count(*) filter (where l.converted_at is not null) / nullif(count(*), 0), 1) as conversion_rate
      from (select source.* from public.leads source where source.organization_id=p_org and source.deleted_at is null and private.workspace_report_row_visible(p_org,'leads','leads.read',source.owner_id)) l
      where l.organization_id = p_org and l.deleted_at is null and l.created_at between p_from and p_to
        and (v_owner is null or l.owner_id = v_owner) and (v_source is null or l.source_id = v_source)
      group by 1) x;
  elsif p_report = 'pipeline' then
    select coalesce(jsonb_agg(x order by x.sort_order), '[]') into v_rows from (
      select st.name as label, st.sort_order, st.probability, count(d.id) as count, coalesce(sum(d.value) filter(where d.currency=v_currency), 0) as value,
             coalesce(round(sum(d.value * coalesce(d.probability, st.probability) / 100.0) filter(where d.currency=v_currency), 2), 0) as weighted_value,
             round(avg(extract(epoch from now() - d.stage_entered_at) / 86400.0)::numeric, 1) as avg_days_in_stage
      from public.pipeline_stages st
      left join (select source.* from public.deals source where source.organization_id=p_org and source.deleted_at is null and private.workspace_report_row_visible(p_org,'deals','deals.read',source.owner_id)) d on d.organization_id=st.organization_id and d.pipeline_id=st.pipeline_id and d.stage_id = st.id and d.deleted_at is null and d.status = 'open' and (v_owner is null or d.owner_id = v_owner)
      where st.organization_id = p_org and st.kind = 'open'
        and st.pipeline_id = coalesce(v_pipeline, (select p.id from public.pipelines p where p.organization_id = p_org and p.is_default))
      group by st.id) x;
  elsif p_report = 'won_lost' then
    select coalesce(jsonb_agg(x), '[]') into v_rows from (
      select d.status as outcome, coalesce(d.lost_reason, '—') as label, count(*) as count, coalesce(sum(d.value) filter(where d.currency=v_currency), 0) as value
      from (select source.* from public.deals source where source.organization_id=p_org and source.deleted_at is null and private.workspace_report_row_visible(p_org,'deals','deals.read',source.owner_id)) d
      where d.organization_id = p_org and d.deleted_at is null and d.status in ('won', 'lost')
        and coalesce(d.won_at, d.lost_at) between p_from and p_to and (v_owner is null or d.owner_id = v_owner)
        and (v_pipeline is null or d.pipeline_id = v_pipeline)
      group by d.status, d.lost_reason order by d.status desc, count(*) desc) x;
  elsif p_report = 'sales_performance' then
    select coalesce(jsonb_agg(x order by x.won_value desc), '[]') into v_rows from (
      select case when d.owner_id is null then 'Unassigned' else coalesce(pr.full_name,'Unnamed member') end as label,
             count(*) filter (where d.status = 'won') as won_count,
             coalesce(sum(d.value) filter (where d.status = 'won' and d.currency=v_currency), 0) as won_value,
             count(*) filter (where d.status = 'lost') as lost_count,
             round(100.0 * count(*) filter (where d.status = 'won') / nullif(count(*) filter (where d.status in ('won', 'lost')), 0), 1) as win_rate,
             round(avg(extract(epoch from (d.won_at - d.created_at)) / 86400.0) filter (where d.status = 'won')::numeric, 1) as avg_days_to_win
      from (select source.* from public.deals source where source.organization_id=p_org and source.deleted_at is null and private.workspace_report_row_visible(p_org,'deals','deals.read',source.owner_id)) d left join public.profiles pr on pr.id=d.owner_id and exists (select 1 from public.organization_memberships member where member.organization_id=p_org and member.user_id=pr.id and member.status='active')
      where d.organization_id = p_org and d.deleted_at is null and d.status in ('won', 'lost')
        and coalesce(d.won_at, d.lost_at) between p_from and p_to
        and (v_pipeline is null or d.pipeline_id = v_pipeline)
      group by d.owner_id,pr.full_name) x;
  elsif p_report = 'forecast' then
    select coalesce(jsonb_agg(x order by x.label), '[]') into v_rows from (
      select coalesce(to_char(date_trunc('month', d.expected_close_date), 'YYYY-MM'), 'No date') as label,
             count(*) as count, coalesce(sum(d.value) filter(where d.currency=v_currency), 0) as value,
             coalesce(round(sum(d.value * coalesce(d.probability, st.probability) / 100.0) filter(where d.currency=v_currency), 2), 0) as weighted_value
      from (select source.* from public.deals source where source.organization_id=p_org and source.deleted_at is null and private.workspace_report_row_visible(p_org,'deals','deals.read',source.owner_id)) d join public.pipeline_stages st on st.id = d.stage_id and st.organization_id=d.organization_id and st.pipeline_id=d.pipeline_id
      where d.organization_id = p_org and d.deleted_at is null and d.status = 'open'
        and (v_owner is null or d.owner_id = v_owner) and (v_pipeline is null or d.pipeline_id = v_pipeline)
      group by 1) x;
  elsif p_report = 'quotations' then
    select coalesce(jsonb_agg(x), '[]') into v_rows from (
      select q.internal_status, q.customer_status, count(*) as count, coalesce(sum(v.total) filter(where q.currency=v_currency), 0) as value
      from (select source.* from public.quotations source where source.organization_id=p_org and source.deleted_at is null and private.workspace_report_row_visible(p_org,'quotations','quotations.read',source.owner_id)) q join public.quotation_versions v on v.id = q.current_version_id and v.organization_id=q.organization_id and v.quotation_id=q.id
      where q.organization_id = p_org and q.deleted_at is null and q.created_at between p_from and p_to
        and (v_owner is null or q.owner_id = v_owner)
      group by q.internal_status, q.customer_status order by count(*) desc) x;
  elsif p_report = 'activities' then
    select coalesce(jsonb_agg(x), '[]') into v_rows from (
      select a.type as label, count(*) as total,
             count(*) filter (where a.status = 'completed') as completed,
             count(*) filter (where a.status in ('open', 'in_progress') and a.due_at < now()) as overdue
      from (select source.* from public.activities source where source.organization_id=p_org and source.deleted_at is null and private.workspace_report_row_visible(p_org,'activities','activities.read',source.owner_id)) a
      where a.organization_id = p_org and a.deleted_at is null and a.created_at between p_from and p_to
        and (v_owner is null or a.owner_id = v_owner)
      group by a.type order by count(*) desc) x;
  elsif p_report = 'team_performance' then
    select coalesce(jsonb_agg(x order by x.label), '[]') into v_rows from (
      select coalesce(pr.full_name,'Unnamed member') as label,
             (select count(*) from (select source.* from public.leads source where source.organization_id=p_org and source.deleted_at is null and private.workspace_report_row_visible(p_org,'leads','leads.read',source.owner_id)) l where l.organization_id = p_org and l.owner_id = m.user_id and l.deleted_at is null and l.created_at between p_from and p_to) as leads,
             (select count(*) from (select source.* from public.leads source where source.organization_id=p_org and source.deleted_at is null and private.workspace_report_row_visible(p_org,'leads','leads.read',source.owner_id)) l where l.organization_id = p_org and l.owner_id = m.user_id and l.converted_at between p_from and p_to) as conversions,
             (select count(*) from (select source.* from public.activities source where source.organization_id=p_org and source.deleted_at is null and private.workspace_report_row_visible(p_org,'activities','activities.read',source.owner_id)) a where a.organization_id = p_org and a.owner_id = m.user_id and a.status='completed' and a.completed_at between p_from and p_to) as activities_completed,
             (select count(*) from (select source.* from public.deals source where source.organization_id=p_org and source.deleted_at is null and private.workspace_report_row_visible(p_org,'deals','deals.read',source.owner_id)) d where d.organization_id = p_org and d.owner_id = m.user_id and d.status='won' and d.won_at between p_from and p_to) as deals_won,
             (select coalesce(sum(d.value) filter(where d.currency=v_currency), 0) from (select source.* from public.deals source where source.organization_id=p_org and source.deleted_at is null and private.workspace_report_row_visible(p_org,'deals','deals.read',source.owner_id)) d where d.organization_id = p_org and d.owner_id = m.user_id and d.status='won' and d.won_at between p_from and p_to) as won_value
      from public.organization_memberships m left join public.profiles pr on pr.id=m.user_id
      where m.organization_id=p_org and m.status='active' and (private.workspace_report_row_visible(p_org,'leads','leads.read',m.user_id) or private.workspace_report_row_visible(p_org,'deals','deals.read',m.user_id) or private.workspace_report_row_visible(p_org,'activities','activities.read',m.user_id))) x;
  else
    perform private.fail('Unknown report.');
  end if;
  return jsonb_build_object('report', p_report, 'rows', v_rows);
end;
$$;
revoke all on function public.crm_report(uuid,text,timestamptz,timestamptz,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.crm_report(uuid,text,timestamptz,timestamptz,jsonb) to authenticated;
