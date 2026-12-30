-- Improvements from the fourth QA round (docs/testing/QA-REPORT-ROUND-4.md), second part.

-- OA6: report days and months follow the organization's own time zone instead of UTC.
create function private.org_timezone(p_org uuid) returns text
language sql stable security definer set search_path='' as $$
 select coalesce((select o.timezone from public.organizations o where o.id=p_org),'UTC')
$$;
revoke all on function private.org_timezone(uuid) from public,anon,authenticated,service_role;

create function pg_temp.patch(p_function regprocedure,p_old text,p_new text,p_times integer default 1) returns void
language plpgsql as $$
declare def text:=pg_catalog.pg_get_functiondef(p_function);
begin
 if (length(def)-length(replace(def,p_old,'')))<>length(p_old)*p_times then
  raise exception 'The function % has changed; review this migration',p_function; end if;
 execute replace(def,p_old,p_new);
end; $$;

select pg_temp.patch('private.crm_report(uuid,text,timestamptz,timestamptz,jsonb)',
 $q$date_trunc('month', l.created_at)$q$,
 $q$date_trunc('month', l.created_at at time zone (select private.org_timezone(p_org)))$q$);
select pg_temp.patch('private.workspace_added_report(uuid,text,timestamptz,timestamptz,jsonb)',
 $q$date_trunc('month',d.won_at)$q$,
 $q$date_trunc('month',d.won_at at time zone (select private.org_timezone(p_org)))$q$);
select pg_temp.patch('private.crm_dashboard_unranked(uuid,timestamptz,timestamptz)',
 $q$date_trunc('month', won_at)$q$,
 $q$date_trunc('month', won_at at time zone (select private.org_timezone(p_org)))$q$);
select pg_temp.patch('private.crm_dashboard_unranked(uuid,timestamptz,timestamptz)',
 $q$won_at >= date_trunc('month', now()) - interval '5 months'$q$,
 $q$won_at >= ((date_trunc('month', now() at time zone (select private.org_timezone(p_org))) - interval '5 months') at time zone (select private.org_timezone(p_org)))$q$);
select pg_temp.patch('private.workspace_deal_builder_counts(uuid,date,date,boolean)',
 $q$at time zone 'UTC'$q$,$q$at time zone (select private.org_timezone(p_org))$q$,2);
do $$
declare def text:=pg_catalog.pg_get_functiondef('public.preview_workspace_custom_report(uuid,text,text[],date,date)'::regprocedure);
begin
 if position($q$at time zone 'UTC'$q$ in def)=0 then raise exception 'The report preview has changed; review this migration'; end if;
 execute replace(def,$q$at time zone 'UTC'$q$,$q$at time zone (select private.org_timezone(p_org))$q$);
end $$;

-- MG2: My performance counts late activities the way the dashboard does: every kind, not only tasks.
select pg_temp.patch('public.workspace_personal_performance_details(uuid,integer)',
 $q$a.type='task' and a.status in ('open','in_progress') and a.due_at<finish$q$,
 $q$a.status in ('open','in_progress') and a.due_at<finish$q$);

-- MG3: customer invoices as a report. Months are the invoice dates; amounts are in the workspace currency only.
alter table private.workspace_saved_reports drop constraint workspace_saved_reports_report_kind_check;
alter table private.workspace_saved_reports add constraint workspace_saved_reports_report_kind_check check (report_kind in (
  'leads_by_status','lead_sources','conversion','pipeline','won_lost','sales_performance','forecast','quotations','activities','team_performance',
  'revenue_by_month','customer_value','companies_by_industry','product_performance','campaign_performance',
  'department_performance','branch_performance','employee_workload','customer_invoices'));
select pg_temp.patch('private.workspace_added_report_allowed(uuid,text)',
 $q$    when 'employee_workload' then array$q$,
 $q$    when 'customer_invoices' then array['quotation.total','quotation.currency']
    when 'employee_workload' then array$q$);
select pg_temp.patch('private.workspace_added_report_allowed(uuid,text)',
 $q$    when 'product_performance' then private.quotation_pricing_allowed(p_org,false) is true$q$,
 $q$    when 'product_performance' then private.quotation_pricing_allowed(p_org,false) is true
    when 'customer_invoices' then private.quotation_pricing_allowed(p_org,false) is true
      and private.crm_allowed(p_org,'quotations','quotations.read',false) is true$q$);
select pg_temp.patch('private.workspace_added_report(uuid,text,timestamptz,timestamptz,jsonb)',
 $q$when 'product_performance' then 'quotation' else 'deal' end$q$,
 $q$when 'product_performance' then 'quotation' when 'customer_invoices' then 'quotation' else 'deal' end$q$);
select pg_temp.patch('private.workspace_added_report(uuid,text,timestamptz,timestamptz,jsonb)',
 $q$  elsif p_report='customer_value' then$q$,
 $q$  elsif p_report='customer_invoices' then
    select coalesce(jsonb_agg(x order by x.label),'[]') into v_rows from (
      select to_char(i.issue_date,'YYYY-MM') as label,count(*) as invoices,
        coalesce(sum(i.total) filter(where i.currency=v_currency),0) as invoiced_value,
        coalesce(sum(i.amount_paid) filter(where i.currency=v_currency),0) as received_value,
        coalesce(sum(i.balance_due) filter(where i.currency=v_currency),0) as outstanding_value,
        coalesce(sum(i.balance_due) filter(where i.currency=v_currency and i.due_date<private.org_today(p_org)),0) as overdue_value
      from public.sales_invoices i where i.organization_id=p_org and i.status in ('issued','partially_paid','paid')
        and i.issue_date between (p_from at time zone private.org_timezone(p_org))::date and (p_to at time zone private.org_timezone(p_org))::date
        and (v_owner is null or i.owner_id=v_owner)
        and private.owner_in((select private.report_owner_filter(p_org,'quotations','quotations.read')),i.owner_id)
      group by 1) x;
  elsif p_report='customer_value' then$q$);
select pg_temp.patch('public.crm_report(uuid,text,timestamptz,timestamptz,jsonb)',
 $q$'branch_performance','employee_workload') then$q$,$q$'branch_performance','employee_workload','customer_invoices') then$q$);
select pg_temp.patch('private.workspace_report_settings_valid(jsonb)',
 $q$'branch_performance','employee_workload') then$q$,$q$'branch_performance','employee_workload','customer_invoices') then$q$);
select pg_temp.patch('private.workspace_save_report_definition(uuid,text,text,integer,date,date)',
 $q$'branch_performance','employee_workload']$q$,$q$'branch_performance','employee_workload','customer_invoices']$q$);
select pg_temp.patch('private.workspace_save_report_definition(uuid,text,text,integer,date,date)',
 $q$'department_performance','branch_performance')$q$,$q$'department_performance','branch_performance','customer_invoices')$q$);
