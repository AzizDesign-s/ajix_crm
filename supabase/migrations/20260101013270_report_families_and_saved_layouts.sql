-- Batch 9: more predefined reports, personal report reminders, fuller saved views,
-- company/product table defaults and per-panel dashboard options.

-- ---------------------------------------------------------------------------
-- 1. Report families
-- ---------------------------------------------------------------------------
alter table private.workspace_saved_reports drop constraint workspace_saved_reports_report_kind_check;
alter table private.workspace_saved_reports add constraint workspace_saved_reports_report_kind_check check (report_kind in (
  'leads_by_status','lead_sources','conversion','pipeline','won_lost','sales_performance','forecast','quotations','activities','team_performance',
  'revenue_by_month','customer_value','companies_by_industry','product_performance','campaign_performance',
  'department_performance','branch_performance','employee_workload'));

-- The field, module and permission rules of the added reports. The page applies the same rules before asking.
create function private.workspace_added_report_allowed(p_org uuid,p_report text) returns boolean
language plpgsql stable security definer set search_path='' as $$
declare needed text[]; item text;
begin
  if private.crm_allowed(p_org,'reports','reports.read',false) is not true or not exists(
    select 1 from public.organization_memberships m where m.organization_id=p_org and m.user_id=(select auth.uid())
      and m.status='active' and m.license_key='full') then return false; end if;
  needed:=case p_report
    when 'revenue_by_month' then array['deal.value','deal.currency','deal.status','deal.won_at']
    when 'customer_value' then array['deal.value','deal.currency','deal.status','deal.won_at','deal.company_id','company.name']
    when 'companies_by_industry' then array['company.industry']
    when 'product_performance' then array['quotation.total','quotation.currency','product.name']
    when 'campaign_performance' then array['lead.campaign_id','lead.converted_at']
    when 'department_performance' then array['deal.value','deal.currency','deal.status','deal.won_at','deal.owner_id','lead.owner_id','lead.converted_at']
    when 'branch_performance' then array['deal.value','deal.currency','deal.status','deal.won_at','deal.owner_id','lead.owner_id','lead.converted_at']
    when 'employee_workload' then array['deal.owner_id','deal.status','lead.owner_id','lead.converted_at']
  end;
  if needed is null then return false; end if;
  foreach item in array needed loop
    if private.workspace_field_visible(p_org,split_part(item,'.',1),split_part(item,'.',2)) is not true then return false; end if;
  end loop;
  return case p_report
    when 'customer_value' then private.crm_allowed(p_org,'companies','companies.read',false) is true
    when 'companies_by_industry' then private.crm_allowed(p_org,'companies','companies.read',false) is true
    when 'product_performance' then private.quotation_pricing_allowed(p_org,false) is true
    when 'branch_performance' then private.crm_allowed(p_org,'team','team.read',false) is true
    else true end;
end; $$;

create function private.workspace_added_report(p_org uuid,p_report text,p_from timestamptz,p_to timestamptz,p_filters jsonb)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
  v_owner uuid; v_pipeline uuid; v_source uuid; v_rows jsonb; v_currency char(3);
  v_filters jsonb:=coalesce(p_filters,'{}'::jsonb);
begin
  if private.workspace_added_report_allowed(p_org,p_report) is not true then perform private.forbid('Your role cannot view this report.'); end if;
  if p_from is null or p_to is null or not isfinite(p_from) or not isfinite(p_to) or p_to<p_from or p_to-p_from>interval '366 days' then
    raise exception 'Invalid reporting range.' using errcode='22023'; end if;
  if jsonb_typeof(v_filters)<>'object' or octet_length(v_filters::text)>400 then
    raise exception 'Invalid report filters.' using errcode='22023'; end if;
  if exists(select 1 from jsonb_each(v_filters) f where f.key not in ('owner_id','pipeline_id','source_id')
    or (f.value<>'null'::jsonb and (jsonb_typeof(f.value)<>'string' or (f.value#>>'{}') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'))) then
    raise exception 'Invalid report filters.' using errcode='22023'; end if;
  v_owner:=(v_filters->>'owner_id')::uuid; v_pipeline:=(v_filters->>'pipeline_id')::uuid; v_source:=(v_filters->>'source_id')::uuid;
  if v_source is not null then raise exception 'Invalid report filters.' using errcode='22023'; end if;
  if v_owner is not null and private.workspace_field_visible(p_org,case p_report
      when 'campaign_performance' then 'lead' when 'companies_by_industry' then 'company' when 'product_performance' then 'quotation' else 'deal' end,'owner_id') is not true then
    perform private.forbid('Your role cannot view owner-level reports.'); end if;
  select o.currency into v_currency from public.organizations o where o.id=p_org;

  if p_report='revenue_by_month' then
    select coalesce(jsonb_agg(x order by x.label),'[]') into v_rows from (
      select to_char(date_trunc('month',d.won_at),'YYYY-MM') as label,count(*) as won_count,
        coalesce(sum(d.value) filter(where d.currency=v_currency),0) as won_value
      from public.deals d where d.organization_id=p_org and d.deleted_at is null and d.status='won' and d.won_at between p_from and p_to
        and (v_owner is null or d.owner_id=v_owner) and (v_pipeline is null or d.pipeline_id=v_pipeline)
        and private.workspace_report_row_visible(p_org,'deals','deals.read',d.owner_id)
      group by 1) x;
  elsif p_report='customer_value' then
    select coalesce(jsonb_agg(x order by x.won_value desc,x.label),'[]') into v_rows from (
      select c.name as label,count(*) as won_count,coalesce(sum(d.value) filter(where d.currency=v_currency),0) as won_value
      from public.deals d join public.companies c on c.organization_id=d.organization_id and c.id=d.company_id and c.deleted_at is null
      where d.organization_id=p_org and d.deleted_at is null and d.status='won' and d.won_at between p_from and p_to
        and (v_owner is null or d.owner_id=v_owner) and (v_pipeline is null or d.pipeline_id=v_pipeline)
        and private.workspace_report_row_visible(p_org,'deals','deals.read',d.owner_id)
        and private.workspace_report_row_visible(p_org,'companies','companies.read',c.owner_id)
      group by c.id,c.name order by 3 desc,1 limit 50) x;
  elsif p_report='companies_by_industry' then
    select coalesce(jsonb_agg(x order by x.count desc,x.label),'[]') into v_rows from (
      select coalesce(nullif(btrim(c.industry),''),'Unspecified') as label,count(*) as count
      from public.companies c where c.organization_id=p_org and c.deleted_at is null and c.created_at between p_from and p_to
        and (v_owner is null or c.owner_id=v_owner)
        and private.workspace_report_row_visible(p_org,'companies','companies.read',c.owner_id)
      group by 1) x;
  elsif p_report='product_performance' then
    -- Lines of the current quotation version. A line without a catalog product is grouped by its own name.
    select coalesce(jsonb_agg(x order by x.accepted_value desc,x.quoted desc,x.label),'[]') into v_rows from (
      select min(i.name) as label,count(distinct q.id) as quoted,count(distinct q.id) filter(where q.customer_status='accepted') as accepted,
        sum(i.quantity) as quantity,
        coalesce(sum(i.line_total) filter(where q.customer_status='accepted' and q.currency=v_currency),0) as accepted_value
      from public.quotations q join public.quotation_items i on i.organization_id=q.organization_id and i.version_id=q.current_version_id
      where q.organization_id=p_org and q.deleted_at is null and q.created_at between p_from and p_to
        and (v_owner is null or q.owner_id=v_owner)
        and private.workspace_report_row_visible(p_org,'quotations','quotations.read',q.owner_id)
      group by coalesce(i.product_id::text,lower(btrim(i.name))) order by 5 desc,2 desc limit 50) x;
  elsif p_report='campaign_performance' then
    select coalesce(jsonb_agg(x order by x.leads desc,x.label),'[]') into v_rows from (
      select c.name as label,count(*) as leads,count(*) filter(where l.converted_at is not null) as converted,
        round(100.0*count(*) filter(where l.converted_at is not null)/count(*),1) as conversion_rate
      from public.leads l join public.campaigns c on c.organization_id=l.organization_id and c.id=l.campaign_id
      where l.organization_id=p_org and l.deleted_at is null and l.created_at between p_from and p_to
        and (v_owner is null or l.owner_id=v_owner)
        and private.workspace_report_row_visible(p_org,'leads','leads.read',l.owner_id)
      group by c.id,c.name) x;
  elsif p_report in ('department_performance','branch_performance') then
    -- Records count for the unit their owner belongs to today.
    select coalesce(jsonb_agg(x order by x.won_value desc,x.label),'[]') into v_rows from (
      select coalesce(case when p_report='department_performance' then dep.name else br.name end,'Unspecified') as label,
        count(*) as members,sum(l.created) as leads,sum(l.converted) as conversions,sum(d.won) as deals_won,sum(d.won_value) as won_value
      from public.organization_memberships m
      left join public.departments dep on dep.organization_id=m.organization_id and dep.id=m.department_id
      left join public.workspace_branches br on br.organization_id=m.organization_id and br.id=m.branch_id
      cross join lateral (select count(*) filter(where s.created_at between p_from and p_to) created,
          count(*) filter(where s.converted_at between p_from and p_to) converted
        from public.leads s where s.organization_id=p_org and s.owner_id=m.user_id and s.deleted_at is null
          and private.workspace_report_row_visible(p_org,'leads','leads.read',s.owner_id)) l
      cross join lateral (select count(*) won,coalesce(sum(s.value) filter(where s.currency=v_currency),0) won_value
        from public.deals s where s.organization_id=p_org and s.owner_id=m.user_id and s.deleted_at is null and s.status='won'
          and s.won_at between p_from and p_to and (v_pipeline is null or s.pipeline_id=v_pipeline)
          and private.workspace_report_row_visible(p_org,'deals','deals.read',s.owner_id)) d
      where m.organization_id=p_org and m.status='active' and private.can_scope(p_org,'reports.read',m.user_id)
        and (v_owner is null or m.user_id=v_owner)
      group by case when p_report='department_performance' then dep.id else br.id end,1) x;
  else
    select coalesce(jsonb_agg(x order by x.open_activities desc,x.label),'[]') into v_rows from (
      select coalesce(pr.full_name,'Unnamed member') as label,l.n as open_leads,d.n as open_deals,a.n as open_activities,a.late as overdue
      from public.organization_memberships m left join public.profiles pr on pr.id=m.user_id
      cross join lateral (select count(*) n from public.leads s where s.organization_id=p_org and s.owner_id=m.user_id and s.deleted_at is null
        and s.archived_at is null and s.converted_at is null and private.workspace_report_row_visible(p_org,'leads','leads.read',s.owner_id)) l
      cross join lateral (select count(*) n from public.deals s where s.organization_id=p_org and s.owner_id=m.user_id and s.deleted_at is null
        and s.status='open' and (v_pipeline is null or s.pipeline_id=v_pipeline)
        and private.workspace_report_row_visible(p_org,'deals','deals.read',s.owner_id)) d
      cross join lateral (select count(*) n,count(*) filter(where s.due_at<now()) late from public.activities s where s.organization_id=p_org
        and s.owner_id=m.user_id and s.deleted_at is null and s.status in ('open','in_progress')
        and private.workspace_report_row_visible(p_org,'activities','activities.read',s.owner_id)) a
      where m.organization_id=p_org and m.status='active' and private.can_scope(p_org,'reports.read',m.user_id)
        and (v_owner is null or m.user_id=v_owner)) x;
  end if;
  return jsonb_build_object('report',p_report,'rows',v_rows);
end; $$;

create or replace function public.crm_report(p_org uuid,p_report text,p_from timestamptz,p_to timestamptz,p_filters jsonb default '{}'::jsonb)
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
  if p_report in ('revenue_by_month','customer_value','companies_by_industry','product_performance','campaign_performance',
    'department_performance','branch_performance','employee_workload') then
    return private.workspace_added_report(p_org,p_report,p_from,p_to,p_filters);
  end if;
  if p_report='quotations' and not private.quotation_pricing_allowed(p_org,false) then
    perform private.forbid('Your role cannot view this quotation report.');
  end if;
  if p_report='won_lost' and private.workspace_field_visible(p_org,'deal','lost_reason') is not true then
    perform private.forbid('Your role cannot view this report.');
  end if;
  if (p_report='lead_sources' or (p_report in ('leads_by_status','conversion') and
      p_filters->>'source_id' is not null)) and private.workspace_lead_source_visible(p_org) is not true then
    perform private.forbid('Your role cannot view this source report or filter.');
  end if;
  if p_report='forecast' and private.workspace_legacy_forecast_fields_visible(p_org) is not true then
    perform private.forbid('Your role cannot view this forecast.');
  end if;
  return private.crm_report(p_org,p_report,p_from,p_to,p_filters);
end; $$;

create or replace function private.workspace_report_settings_valid(p_settings jsonb) returns boolean
language plpgsql immutable set search_path='' as $$
begin
 if p_settings is null or jsonb_typeof(p_settings)<>'object' or coalesce(p_settings->>'report','') not in
  ('leads_by_status','lead_sources','conversion','pipeline','won_lost','sales_performance','forecast','quotations','activities','team_performance',
   'revenue_by_month','customer_value','companies_by_industry','product_performance','campaign_performance',
   'department_performance','branch_performance','employee_workload') then return false; end if;
 if p_settings-array['report','days']='{}'::jsonb then return coalesce(p_settings->>'days','') in ('7','30','90','365'); end if;
 return p_settings-array['report','from','to']='{}'::jsonb and p_settings->>'report' not in ('pipeline','forecast','employee_workload')
  and coalesce(p_settings->>'from','') ~ '^\d{4}-\d{2}-\d{2}$' and coalesce(p_settings->>'to','') ~ '^\d{4}-\d{2}-\d{2}$'
  and (p_settings->>'to')::date-(p_settings->>'from')::date between 0 and 364;
exception when others then return false;
end; $$;

create or replace function private.workspace_save_report_definition(p_org uuid,p_name text,p_kind text,p_days integer,p_start date,p_end date)
returns void language plpgsql security definer set search_path='' as $$
declare v_user uuid:=(select auth.uid());
  added constant text[]:=array['revenue_by_month','customer_value','companies_by_industry','product_performance','campaign_performance',
    'department_performance','branch_performance','employee_workload'];
begin
  if v_user is null or not coalesce(private.crm_allowed(p_org,'reports','reports.read',false),false)
    or not exists(select 1 from public.organization_memberships m where m.organization_id=p_org
      and m.user_id=v_user and m.status='active' and m.license_key='full')
    then perform private.forbid(); end if;
  if p_kind=any(added) and private.workspace_added_report_allowed(p_org,p_kind) is not true then perform private.forbid(); end if;
  if p_start is not null or p_end is not null then
    if p_days is not null or p_start is null or p_end is null
      or p_kind is null or p_kind not in ('leads_by_status','lead_sources','conversion','won_lost','sales_performance','quotations','activities','team_performance',
        'revenue_by_month','customer_value','companies_by_industry','product_performance','campaign_performance','department_performance','branch_performance')
      or p_start not between date '0001-01-01' and date '9999-12-31'
      or p_end not between p_start and date '9999-12-31'
      or p_end-p_start not between 0 and 364
      then raise exception 'Invalid report date definition.' using errcode='22023'; end if;
    if (p_kind in ('won_lost','sales_performance','team_performance') and
      (not private.workspace_field_visible(p_org,'deal','value') or not private.workspace_field_visible(p_org,'deal','currency')))
      or (p_kind in ('sales_performance','team_performance') and not private.workspace_field_visible(p_org,'deal','owner_id'))
      or (p_kind='team_performance' and not private.workspace_field_visible(p_org,'lead','owner_id'))
      or (p_kind='quotations' and (not private.workspace_field_visible(p_org,'quotation','total')
        or not private.workspace_field_visible(p_org,'quotation','currency')))
      then perform private.forbid(); end if;
  end if;
  perform pg_advisory_xact_lock(hashtextextended('workspace_saved_reports:'||p_org::text||':'||v_user::text,0));
  insert into private.workspace_saved_report_generations(organization_id,user_id) values(p_org,v_user)
    on conflict(organization_id,user_id) do update set revision=workspace_saved_report_generations.revision+1;
  if (select count(*) from private.workspace_saved_reports r where r.organization_id=p_org and r.user_id=v_user)>=10
    then perform private.fail('Saved report limit reached.'); end if;
  insert into private.workspace_saved_reports(organization_id,user_id,name,report_kind,range_days,range_start,range_end)
    values(p_org,v_user,btrim(p_name),p_kind,p_days,p_start,p_end);
end; $$;

-- ---------------------------------------------------------------------------
-- 2. Report reminders: a notice linking to the live report. No figures are stored or sent.
-- ---------------------------------------------------------------------------
create table private.workspace_report_reminders(
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  report text not null check(report ~ '^[a-z_]{1,40}$'),
  range_days integer not null check(range_days in (7,30,90,365)),
  frequency text not null check(frequency in ('daily','weekly','monthly')),
  next_on date not null,
  created_at timestamptz not null default now(),
  unique(organization_id,id), unique(organization_id,user_id,report,range_days)
);
create index workspace_report_reminders_due on private.workspace_report_reminders(next_on);
create index workspace_report_reminders_user on private.workspace_report_reminders(user_id);
alter table private.workspace_report_reminders enable row level security;
revoke all on private.workspace_report_reminders from public,anon,authenticated,service_role;

create function private.workspace_next_report_day(p_from date,p_frequency text) returns date
language sql immutable set search_path='' as $$
 select case p_frequency when 'daily' then p_from+1 when 'weekly' then p_from+7 else (p_from+interval '1 month')::date end
$$;

create function public.workspace_report_reminders(p_org uuid,p_operation text,p_id uuid default null,p_report text default null,p_days integer default null,p_frequency text default null)
returns jsonb language plpgsql volatile security definer set search_path='' as $$
declare actor uuid:=(select auth.uid()); today date;
begin
 if actor is null or private.crm_allowed(p_org,'reports','reports.read',false) is not true or not exists(
  select 1 from public.organization_memberships m where m.organization_id=p_org and m.user_id=actor and m.status='active' and m.license_key='full')
  then perform private.forbid(); end if;
 if p_operation='list' then
  return (select coalesce(jsonb_agg(jsonb_build_object('id',r.id,'report',r.report,'days',r.range_days,'frequency',r.frequency,'next_on',r.next_on)
    order by r.created_at,r.id),'[]'::jsonb) from private.workspace_report_reminders r where r.organization_id=p_org and r.user_id=actor);
 elsif p_operation='remove' then
  delete from private.workspace_report_reminders r where r.organization_id=p_org and r.user_id=actor and r.id=p_id;
  return jsonb_build_object('status',case when found then 'ok' else 'unavailable' end);
 elsif p_operation='add' then
  if private.workspace_report_settings_valid(jsonb_build_object('report',p_report,'days',p_days)) is not true
   or coalesce(p_frequency,'') not in ('daily','weekly','monthly') then raise exception 'Invalid report reminder.' using errcode='22023'; end if;
  perform pg_advisory_xact_lock(hashtextextended('report_reminders:'||p_org::text||actor::text,0));
  if (select count(*) from private.workspace_report_reminders r where r.organization_id=p_org and r.user_id=actor and (r.report,r.range_days)<>(p_report,p_days))>=10
   then return '{"status":"limit"}'::jsonb; end if;
  select (now() at time zone o.timezone)::date into today from public.organizations o where o.id=p_org;
  insert into private.workspace_report_reminders as r(organization_id,user_id,report,range_days,frequency,next_on)
   values(p_org,actor,p_report,p_days,p_frequency,private.workspace_next_report_day(today,p_frequency))
   on conflict(organization_id,user_id,report,range_days) do update set frequency=excluded.frequency,next_on=excluded.next_on;
  return '{"status":"ok"}'::jsonb;
 end if;
 raise exception 'Invalid operation' using errcode='22023';
end; $$;

create function private.member_can_read_reports(p_org uuid,p_user uuid) returns boolean
language plpgsql security definer set search_path='' as $$
declare saved text:=coalesce(current_setting('request.jwt.claims',true),''); saved_sub text:=coalesce(current_setting('request.jwt.claim.sub',true),''); allowed boolean;
begin
 perform set_config('request.jwt.claim.sub','',true);
 perform set_config('request.jwt.claims',jsonb_build_object('sub',p_user,'role','authenticated','aal','aal2')::text,true);
 allowed:=auth.uid()=p_user and private.crm_allowed(p_org,'reports','reports.read',false);
 perform set_config('request.jwt.claims',saved,true);
 perform set_config('request.jwt.claim.sub',saved_sub,true);
 return coalesce(allowed,false);
end; $$;

create function public.emit_workspace_report_reminders(p_limit integer default 100) returns integer
language plpgsql security definer set search_path='' as $$
declare x record; sent integer:=0; cap integer:=greatest(1,least(500,coalesce(p_limit,100)));
begin
 for x in
  select r.*,(now() at time zone o.timezone)::date today from private.workspace_report_reminders r
   join public.organizations o on o.id=r.organization_id and o.status='active'
   join public.organization_memberships m on m.organization_id=r.organization_id and m.user_id=r.user_id and m.status='active' and m.license_key='full'
  where r.next_on<=(now() at time zone o.timezone)::date order by r.next_on,r.id limit cap for update of r skip locked
 loop
  -- Missed days are not repeated: the next date always lies after today.
  update private.workspace_report_reminders set next_on=private.workspace_next_report_day(x.today,x.frequency) where id=x.id;
  continue when private.member_can_read_reports(x.organization_id,x.user_id) is not true;
  insert into public.notifications(organization_id,user_id,type,title,link) values(x.organization_id,x.user_id,'report.reminder',
   'Report to review: '||replace(x.report,'_',' ')||' (last '||x.range_days||' days)','/app/reports?report='||x.report||'&range='||x.range_days);
  sent:=sent+1;
 end loop;
 return sent;
end; $$;

-- ---------------------------------------------------------------------------
-- 3. Saved list views may also keep conditions, unit, columns and grouping
-- ---------------------------------------------------------------------------
alter table private.workspace_saved_list_views drop constraint workspace_saved_list_views_settings_check;
alter table private.workspace_saved_list_views add constraint workspace_saved_list_views_settings_check check(jsonb_typeof(settings)='object' and octet_length(settings::text)<=3072);
alter table private.workspace_named_list_views drop constraint workspace_named_list_views_settings_check;
alter table private.workspace_named_list_views add constraint workspace_named_list_views_settings_check check(jsonb_typeof(settings)='object' and octet_length(settings::text)<=3072);
alter table private.workspace_shared_presets drop constraint workspace_shared_presets_settings_check;
alter table private.workspace_shared_presets add constraint workspace_shared_presets_settings_check check(jsonb_typeof(settings)='object' and octet_length(settings::text)<=3072);

create function private.workspace_list_rules_valid(p_rules jsonb) returns boolean
language plpgsql immutable set search_path='' as $$
declare grp jsonb; item jsonb;
begin
  if jsonb_typeof(p_rules)<>'object' or p_rules-array['m','g']<>'{}'::jsonb or coalesce(p_rules->>'m','') not in ('all','any')
    or jsonb_typeof(p_rules->'g') is distinct from 'array' or jsonb_array_length(p_rules->'g') not between 1 and 3 then return false; end if;
  for grp in select value from jsonb_array_elements(p_rules->'g') loop
    if jsonb_typeof(grp)<>'object' or grp-array['m','r']<>'{}'::jsonb or coalesce(grp->>'m','') not in ('all','any')
      or jsonb_typeof(grp->'r') is distinct from 'array' or jsonb_array_length(grp->'r') not between 1 and 4 then return false; end if;
    for item in select value from jsonb_array_elements(grp->'r') loop
      if jsonb_typeof(item)<>'array' or jsonb_array_length(item)<>3
        or exists(select 1 from jsonb_array_elements(item) v where jsonb_typeof(v.value)<>'string')
        or (item->>0) !~ '^[a-z_]{1,40}$' or (item->>1) !~ '^[a-z_]{1,10}$' or char_length(item->>2)>80 then return false; end if;
    end loop;
  end loop;
  return true;
end; $$;

create or replace function private.workspace_list_settings_valid(p_entity text,p_settings jsonb) returns boolean
language plpgsql immutable set search_path='' as $$
declare sorts text[]; allowed_filters jsonb; base jsonb; cols jsonb; k text;
begin
  case p_entity
    when 'leads' then
      sorts:=array['created_at','full_name','score','priority','next_follow_up_at'];
      allowed_filters:='{"view":["active","converted","archived"],"priority":["low","medium","high","urgent"]}';
    when 'contacts' then sorts:=array['created_at','full_name']; allowed_filters:='{}';
    when 'companies' then
      sorts:=array['created_at','name','industry'];
      allowed_filters:='{"size":["1-10","11-50","51-200","201-500","501-1000","1000+"]}';
    when 'products' then
      sorts:=array['name','created_at','sku'];
      allowed_filters:='{"type":["product","service"],"status":["active","inactive"]}';
    when 'deals' then sorts:=array['created_at','name','expected_close_date']; allowed_filters:='{"status":["open","won","lost"]}';
    else return false;
  end case;
  if p_settings is null or jsonb_typeof(p_settings)<>'object' or octet_length(p_settings::text)>3072 then return false; end if;
  base:=p_settings-array['rules','unit','columns','group'];
  if not (base ?& array['sort','direction','filters'])
    or base-array['sort','direction','filters']<>'{}'::jsonb
    or jsonb_typeof(base->'filters')<>'object'
    or jsonb_typeof(base->'sort') not in ('string','null')
    or jsonb_typeof(base->'direction') not in ('string','null')
    or (base->>'sort' is not null and not ((base->>'sort')=any(sorts)))
    or (base->>'direction' is not null and (base->>'sort' is null or base->>'direction' not in ('asc','desc')))
  then return false; end if;
  if p_settings ? 'rules' and private.workspace_list_rules_valid(p_settings->'rules') is not true then return false; end if;
  if p_settings ? 'unit' and (jsonb_typeof(p_settings->'unit')<>'string'
    or (p_settings->>'unit') !~ '^(team|department|branch):[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$') then return false; end if;
  if p_settings ? 'group' and (jsonb_typeof(p_settings->'group')<>'string' or (p_settings->>'group') !~ '^[a-z_]{1,32}$') then return false; end if;
  if p_settings ? 'columns' then
    cols:=p_settings->'columns';
    if jsonb_typeof(cols)<>'object' or cols-array['order','hidden','density']<>'{}'::jsonb
      or coalesce(cols->>'density','') not in ('compact','comfortable','spacious') then return false; end if;
    foreach k in array array['order','hidden'] loop
      if jsonb_typeof(cols->k) is distinct from 'array' or jsonb_array_length(cols->k)>16
        or exists(select 1 from jsonb_array_elements(cols->k) v where jsonb_typeof(v.value)<>'string' or (v.value#>>'{}') !~ '^[a-z_]{1,32}$')
        then return false; end if;
    end loop;
  end if;
  return not exists(select 1 from jsonb_each(base->'filters') f(key,value) where jsonb_typeof(f.value)<>'string'
    or not coalesce((allowed_filters->f.key) @> jsonb_build_array(f.value),false));
end; $$;

create or replace function private.workspace_list_settings_permitted(p_org uuid,p_entity text,p_settings jsonb) returns boolean
language sql stable security definer set search_path='' as $$
  select coalesce(private.workspace_list_settings_valid(p_entity,p_settings),false) and coalesce((
    select r.is_superuser or not exists (
      select 1 from public.field_permissions f where f.organization_id=m.organization_id and f.role_id=m.role_id
        and f.entity=case p_entity when 'companies' then 'company' else left(p_entity,-1) end and f.access='hidden'
        and (f.field=p_settings->>'sort'
          or (p_settings->>'sort'='full_name' and f.field in ('first_name','last_name'))
          or (p_settings->'filters' ? 'priority' and f.field='priority')
          or (p_settings->'filters' ? 'view' and f.field in ('status','status_id','archived_at','converted_at','deleted_at','is_converted','converted_contact_id','converted_company_id','converted_deal_id'))
          or (p_settings->'filters' ? 'size' and f.field='size_range')
          or (p_settings->'filters' ? 'type' and f.field='item_type')
          or (p_settings->'filters' ? 'status' and f.field='status')
          or (p_settings ? 'unit' and f.field='owner_id')
          or exists(select 1 from jsonb_path_query(p_settings,'$.rules.g[*].r[*][0]') q(name) where q.name#>>'{}'=f.field))
    )
    from public.organization_memberships m join public.organization_roles r on r.id=m.role_id and r.organization_id=m.organization_id
    where m.organization_id=p_org and m.user_id=(select auth.uid()) and m.status='active' and m.license_key='full'
  ),false);
$$;

-- ---------------------------------------------------------------------------
-- 4. Workspace and role column defaults for companies and products
-- ---------------------------------------------------------------------------
create table private.workspace_record_table_defaults(
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  entity text not null check(entity in ('companies','products')),
  role_id uuid,
  layout jsonb not null check(jsonb_typeof(layout)='object' and octet_length(layout::text)<=1024),
  unique(organization_id,id),
  foreign key(organization_id,role_id) references public.organization_roles(organization_id,id) on delete cascade
);
create unique index workspace_record_table_defaults_one on private.workspace_record_table_defaults(organization_id,entity,coalesce(role_id,'00000000-0000-0000-0000-000000000000'::uuid));
alter table private.workspace_record_table_defaults enable row level security;
revoke all on private.workspace_record_table_defaults from public,anon,authenticated,service_role;

create function private.record_table_role_target_allowed(p_org uuid,p_actor uuid,p_target uuid,p_permission text) returns boolean
language sql stable security definer set search_path='' as $$
  select exists(
    select 1 from public.organization_roles a join public.organization_roles t on t.organization_id=a.organization_id
    where a.organization_id=p_org and a.id=p_actor and t.id=p_target and not t.is_superuser
      and exists(select 1 from public.role_permissions rp where rp.organization_id=p_org and rp.role_id=t.id and rp.permission_key=p_permission)
      and (a.is_superuser or (
        t.rank<a.rank
        and not exists(select 1 from public.role_permissions target
          left join public.role_permissions own on own.organization_id=p_org and own.role_id=a.id and own.permission_key=target.permission_key
          where target.organization_id=p_org and target.role_id=t.id
            and (own.scope is null or private.scope_rank(target.scope)>private.scope_rank(own.scope)))
        and not exists(select 1 from public.field_permissions own
          left join public.field_permissions target on target.organization_id=p_org and target.role_id=t.id and target.entity=own.entity and target.field=own.field
          where own.organization_id=p_org and own.role_id=a.id and (target.access is null or (own.access='hidden' and target.access<>'hidden')))
      ))
  );
$$;

create function public.workspace_record_table_default(p_org uuid,p_entity text,p_operation text,p_target uuid default null,p_layout jsonb default null)
returns jsonb language plpgsql volatile security definer set search_path='' as $$
declare actor uuid:=(select auth.uid()); v_role uuid; v_actor public.organization_roles; visible jsonb; permission text; can_org boolean; can_role boolean; targets jsonb:='[]'::jsonb;
begin
  if p_entity is null or p_entity not in ('companies','products') or actor is null
    or private.crm_allowed(p_org,p_entity,p_entity||'.read',false) is not true then perform private.forbid(); end if;
  permission:=p_entity||'.read';
  select m.role_id into v_role from public.organization_memberships m where m.organization_id=p_org and m.user_id=actor and m.status='active' and m.license_key='full';
  if not found then perform private.forbid(); end if;
  can_org:=coalesce((select auth.jwt())->>'aal','')='aal2' and private.crm_allowed(p_org,'settings','settings.manage',true) is true;
  can_role:=can_org and private.crm_allowed(p_org,'roles','roles.manage',true) is true;
  select coalesce(jsonb_agg(v.alias),'[]'::jsonb) into visible from (values
    ('companies','industry','industry'),('companies','segment','segment'),('companies','size_range','size_range'),('companies','contacts_count','id'),
    ('companies','annual_revenue','annual_revenue'),('companies','owner_name','owner_id'),
    ('products','sku','sku'),('products','item_type','item_type'),('products','unit_price','unit_price'),('products','unit','unit'),
    ('products','tax_label','tax_category'),('products','status','status')) v(entity,alias,field)
   where v.entity=p_entity and private.workspace_field_visible(p_org,case p_entity when 'companies' then 'company' else 'product' end,v.field);
  if p_operation='read' then
    if can_role then
      select coalesce(jsonb_agg(jsonb_build_object('id',s.id,'name',s.name,'hasDefault',s.has_default) order by s.name,s.id),'[]'::jsonb) into targets from (
        select r.id,r.name,d.role_id is not null has_default from public.organization_roles r
        left join private.workspace_record_table_defaults d on d.organization_id=p_org and d.entity=p_entity and d.role_id=r.id
        where r.organization_id=p_org and private.record_table_role_target_allowed(p_org,v_role,r.id,permission) order by r.name,r.id limit 100) s;
    end if;
    return jsonb_build_object(
      'workspace',(select private.project_contact_role_layout(d.layout,visible) from private.workspace_record_table_defaults d where d.organization_id=p_org and d.entity=p_entity and d.role_id is null),
      'layout',(select private.project_contact_role_layout(d.layout,visible) from private.workspace_record_table_defaults d where d.organization_id=p_org and d.entity=p_entity and d.role_id=v_role),
      'roles',targets);
  end if;
  if p_operation is null or p_operation not in ('save','clear') or not can_org then perform private.forbid(); end if;
  if p_target is not null then
    if not can_role then perform private.forbid(); end if;
    v_actor:=private.lock_role_policy_actor(p_org);
    perform private.check_role_field_policy(p_org,p_target);
    if not private.record_table_role_target_allowed(p_org,v_actor.id,p_target,permission) then perform private.forbid(); end if;
  end if;
  if p_operation='clear' then
    delete from private.workspace_record_table_defaults d where d.organization_id=p_org and d.entity=p_entity and d.role_id is not distinct from p_target;
    if found then perform private.log_audit('organization',p_org,'record_table_default.cleared','workspace_record_table_defaults',coalesce(p_target,p_org),null,jsonb_build_object('entity',p_entity)); end if;
    return null;
  end if;
  if p_layout is null or jsonb_typeof(p_layout)<>'object' or octet_length(p_layout::text)>1024 or not (p_layout ?& array['order','hidden','density'])
    or p_layout-array['order','hidden','density']<>'{}'::jsonb or jsonb_typeof(p_layout->'order')<>'array' or jsonb_typeof(p_layout->'hidden')<>'array'
    or coalesce(p_layout->>'density','') not in ('compact','comfortable','spacious') then raise exception 'Invalid column layout.' using errcode='22023'; end if;
  if not (p_layout->'order')<@visible or not (p_layout->'hidden')<@visible
    or (select count(distinct value) from jsonb_array_elements(p_layout->'order'))<>jsonb_array_length(p_layout->'order')
    or (select count(distinct value) from jsonb_array_elements(p_layout->'hidden'))<>jsonb_array_length(p_layout->'hidden')
    then raise exception 'Invalid columns.' using errcode='22023'; end if;
  insert into private.workspace_record_table_defaults(organization_id,entity,role_id,layout) values(p_org,p_entity,p_target,p_layout)
    on conflict(organization_id,entity,coalesce(role_id,'00000000-0000-0000-0000-000000000000'::uuid)) do update set layout=excluded.layout;
  perform private.log_audit('organization',p_org,'record_table_default.saved','workspace_record_table_defaults',coalesce(p_target,p_org),null,jsonb_build_object('entity',p_entity));
  return p_layout;
end; $$;

-- ---------------------------------------------------------------------------
-- 5. Dashboard: one extra copy of a chart panel, and a title, chart type and legend per panel.
--    The old limit of 14 panels also refused layouts of people who can see all 17.
-- ---------------------------------------------------------------------------
alter table private.workspace_named_dashboard_layouts drop constraint workspace_named_dashboard_layouts_layout_check;
alter table private.workspace_named_dashboard_layouts add constraint workspace_named_dashboard_layouts_layout_check check(jsonb_typeof(layout)='object' and octet_length(layout::text)<=3072);

create function private.workspace_dashboard_panel_ids(p_ids text[]) returns text[]
language sql immutable set search_path='' as $$
  select coalesce(p_ids,'{}')||array(select id||'~2' from unnest(p_ids) id where id in ('pipeline','lead-status','lead-sources','won-trend','lead-conversion'))
$$;

create or replace function private.workspace_dashboard_layout_shape_valid(p_layout jsonb) returns boolean
language plpgsql immutable set search_path='' as $$
begin
  if p_layout is null or octet_length(p_layout::text)>3072 or jsonb_typeof(p_layout)<>'object' then return false; end if;
  return (p_layout-array['order','hidden','wide','options'])='{}'::jsonb
    and (p_layout ?& array['order','hidden'])
    and jsonb_typeof(p_layout->'order')='array' and jsonb_typeof(p_layout->'hidden')='array'
    and (not(p_layout ? 'wide') or jsonb_typeof(p_layout->'wide')='array')
    and (not(p_layout ? 'options') or jsonb_typeof(p_layout->'options')='object');
end; $$;

create or replace function private.workspace_dashboard_layout_valid(p_layout jsonb,p_ids text[]) returns boolean
language plpgsql immutable set search_path='' as $$
declare ids text[]:=private.workspace_dashboard_panel_ids(p_ids);
begin
  if private.workspace_dashboard_layout_shape_valid(p_layout) is not true then return false; end if;
  if jsonb_array_length(p_layout->'order')>cardinality(ids) or jsonb_array_length(p_layout->'hidden')>cardinality(ids)
    or not (p_layout->'order')<@to_jsonb(ids) or not (p_layout->'hidden')<@to_jsonb(ids) then return false; end if;
  if p_layout ? 'wide' and (jsonb_array_length(p_layout->'wide')>cardinality(ids) or not (p_layout->'wide')<@to_jsonb(ids)) then return false; end if;
  return not (p_layout ? 'options') or not exists(select 1 from jsonb_each(p_layout->'options') o(key,value)
    where not (o.key=any(ids)) or jsonb_typeof(o.value)<>'object' or (case when jsonb_typeof(o.value)<>'object' then true else
      o.value-array['title','chart','legend']<>'{}'::jsonb
      or (o.value ? 'title' and (jsonb_typeof(o.value->'title')<>'string' or char_length(o.value->>'title') not between 1 and 60))
      or (o.value ? 'chart' and coalesce(o.value->>'chart','') not in ('bar','line','donut','funnel','table'))
      or (o.value ? 'legend' and jsonb_typeof(o.value->'legend')<>'boolean') end));
end; $$;

create or replace function private.workspace_dashboard_layout_projection(p_layout jsonb,p_ids text[]) returns jsonb
language plpgsql immutable set search_path='' as $$
declare key text; projected jsonb:='{}'::jsonb; values_json jsonb; ids text[]:=private.workspace_dashboard_panel_ids(p_ids);
begin
  if p_layout is null then return null; end if;
  foreach key in array array['order','hidden','wide'] loop
    if p_layout ? key then
      select coalesce(jsonb_agg(x.value order by x.first_position),'[]'::jsonb) into values_json
      from (
        select j.value,min(j.ordinality) first_position
        from jsonb_array_elements_text(p_layout->key) with ordinality j(value,ordinality)
        where j.value=any(ids) group by j.value
      ) x;
      projected:=projected||jsonb_build_object(key,values_json);
    end if;
  end loop;
  if p_layout ? 'options' then
    projected:=projected||jsonb_build_object('options',(select coalesce(jsonb_object_agg(o.key,o.value),'{}'::jsonb) from jsonb_each(p_layout->'options') o where o.key=any(ids)));
  end if;
  return projected;
end; $$;

-- ---------------------------------------------------------------------------
-- 6. Function grants
-- ---------------------------------------------------------------------------
revoke all on function private.workspace_added_report_allowed(uuid,text),private.workspace_added_report(uuid,text,timestamptz,timestamptz,jsonb),
 private.workspace_next_report_day(date,text),private.member_can_read_reports(uuid,uuid),private.workspace_list_rules_valid(jsonb),
 private.record_table_role_target_allowed(uuid,uuid,uuid,text),private.workspace_dashboard_panel_ids(text[]),
 public.workspace_report_reminders(uuid,text,uuid,text,integer,text),public.emit_workspace_report_reminders(integer),
 public.workspace_record_table_default(uuid,text,text,uuid,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.workspace_report_reminders(uuid,text,uuid,text,integer,text),
 public.workspace_record_table_default(uuid,text,text,uuid,jsonb) to authenticated;
grant execute on function public.emit_workspace_report_reminders(integer) to service_role;
