-- Employee sign-ins for people who may read the audit log. A sign-in belongs to the account, not to one
-- workspace, so people who also use another workspace are left out and only sign-ins since joining count.
create function public.workspace_employee_sign_ins(p_org uuid,p_member uuid default null,p_offset integer default 0,p_limit integer default 25) returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
 if (select auth.uid()) is null or private.has_full_workspace_membership(p_org) is not true
  or private.crm_allowed(p_org,'settings','audit.read',false) is not true
  or private.crm_allowed(p_org,'team','team.read',false) is not true then perform private.forbid(); end if;
 return (with people as (
   select m.user_id,coalesce(m.joined_at,m.created_at) since,private.account_used_elsewhere(p_org,m.user_id) shared
   from public.organization_memberships m where m.organization_id=p_org and m.status='active' and (p_member is null or m.user_id=p_member)
  ), seen as (
   select s.user_id,s.signed_in_at,s.device,s.new_device from private.account_sign_ins s join people p on p.user_id=s.user_id
   where not p.shared and s.signed_in_at>=p.since
  )
  select jsonb_build_object('total',(select count(*) from seen),'shared',(select count(*) from people where shared),
   'rows',coalesce((select jsonb_agg(jsonb_build_object('user_id',x.user_id,'at',x.signed_in_at,'device',x.device,'new_device',x.new_device)
     order by x.signed_in_at desc,x.user_id) from (select * from seen order by signed_in_at desc,user_id
     offset greatest(0,least(20000,coalesce(p_offset,0))) limit greatest(1,least(100,coalesce(p_limit,25)))) x),'[]')));
end; $$;

-- Leads and their results by one marketing dimension, for leads created in whole workspace days.
create function public.workspace_marketing_report(p_org uuid,p_dimension text,p_from date,p_to date) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare zone text; money text; qualified boolean; converted boolean; won boolean; amount boolean; needed text[];
begin
 if private.has_full_workspace_membership(p_org) is not true
  or private.crm_allowed(p_org,'marketing','marketing.read',false) is not true
  or private.crm_allowed(p_org,'leads','leads.read',false) is not true then perform private.forbid(); end if;
 needed:=case p_dimension when 'source' then array['source_id'] when 'campaign' then array['campaign_id'] when 'channel' then array['campaign_id']
  when 'utm' then array['utm','utm_source'] when 'month' then array[]::text[] end;
 if needed is null or p_from is null or p_to is null or p_to-p_from not between 0 and 365 then
  raise exception 'Invalid marketing report' using errcode='22023'; end if;
 if exists(select 1 from unnest(needed||array['created_at']) f(field) where private.workspace_field_visible(p_org,'lead',f.field) is not true) 
  or (p_dimension='source' and private.workspace_lead_source_visible(p_org) is not true) then perform private.forbid(); end if;
 qualified:=private.workspace_field_visible(p_org,'lead','qualified_at') is true;
 converted:=private.workspace_field_visible(p_org,'lead','converted_at') is true;
 won:=coalesce(private.crm_allowed(p_org,'deals','deals.read',false),false)
  and not exists(select 1 from unnest(array['status','won_at','lead_id']) f(field) where private.workspace_field_visible(p_org,'deal',f.field) is not true);
 amount:=won and private.workspace_field_visible(p_org,'deal','value') is true and private.workspace_field_visible(p_org,'deal','currency') is true;
 select o.timezone,o.currency into zone,money from public.organizations o where o.id=p_org;
 return (with chosen as (
   select l.id,l.qualified_at,l.converted_at,
    case p_dimension when 'source' then s.name when 'campaign' then c.name when 'channel' then c.channel
     when 'month' then to_char(l.created_at at time zone zone,'YYYY-MM')
     else case when u.src is null then null when u.src in ('facebook','fb') then 'facebook' when u.src in ('instagram','ig') then 'instagram'
      when u.src in ('meta','google','bing','linkedin','tiktok','newsletter','direct','referral') then u.src else 'other' end end label
   from public.leads l
    left join public.lead_sources s on s.organization_id=l.organization_id and s.id=l.source_id
    left join public.campaigns c on c.organization_id=l.organization_id and c.id=l.campaign_id
    cross join lateral (select coalesce(nullif(lower(btrim(left(l.utm->>'utm_source',64))),''),nullif(lower(btrim(left(l.utm->>'source',64))),'')) src) u
   where l.organization_id=p_org and l.deleted_at is null
    and l.created_at>=(p_from::timestamp at time zone zone) and l.created_at<((p_to+1)::timestamp at time zone zone)
    and private.crm_can(p_org,'leads','leads.read',l.owner_id,false)
  ), wins as (
   select h.id,count(*) n,coalesce(sum(d.value) filter(where d.currency=money),0) total,count(*) filter(where d.currency is distinct from money) other
   from chosen h join public.deals d on d.organization_id=p_org and d.lead_id=h.id and d.status='won' and d.deleted_at is null
   where won and private.crm_can(p_org,'deals','deals.read',d.owner_id,false) group by h.id
  ), grouped as (
   select h.label,count(*) leads,count(*) filter(where h.qualified_at is not null) qualified,count(*) filter(where h.converted_at is not null) converted,
    coalesce(sum(w.n),0) won,coalesce(sum(w.total),0) won_value,coalesce(sum(w.other),0) other
   from chosen h left join wins w on w.id=h.id group by h.label
  )
  select jsonb_build_object('currency',money,'groups',(select count(*) from grouped),
   'other_currency',case when amount then coalesce((select sum(g.other) from grouped g),0) else 0 end,
   'rows',coalesce((select jsonb_agg(jsonb_build_object('label',g.label,'leads',g.leads,'qualified',case when qualified then g.qualified end,
     'converted',case when converted then g.converted end,'won',case when won then g.won end,'won_value',case when amount then g.won_value::text end)
     order by case when p_dimension='month' then g.label end,g.leads desc,g.label) from (select * from grouped order by leads desc,label limit 100) g),'[]')));
end; $$;

-- More report builder datasets. Every row still needs both report and record access.
create function private.workspace_builder_people_visible(p_org uuid) returns boolean
language sql stable security definer set search_path='' as $$
 select coalesce(private.workspace_field_visible(p_org,'profile','full_name') and private.workspace_field_visible(p_org,'employee','full_name'),false);
$$;
CREATE OR REPLACE FUNCTION private.workspace_validate_builder_definition(p_org uuid, p_dataset text, p_metrics text[], p_start date, p_end date)
 RETURNS text
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare report_key text; available text[];
begin
  if not coalesce(private.crm_allowed(p_org,'reports','reports.read',false),false) then perform private.forbid(); end if;
  if p_start is null or p_end is null or p_start not between date '0001-01-01' and date '9999-12-31'
    or p_end not between p_start and date '9999-12-31' or p_end-p_start not between 0 and 364
    or p_metrics is null or cardinality(p_metrics) not between 1 and 3 then
    raise exception 'Invalid custom report definition' using errcode='22023'; end if;
  if p_dataset='leads' then
    report_key:='leads_by_status'; available:=array['count'];
    if not coalesce(private.crm_allowed(p_org,'leads','leads.read',false),false)
      or not private.workspace_field_visible(p_org,'lead','status_id')
      or not private.workspace_field_visible(p_org,'lead','created_at') then perform private.forbid(); end if;
  elsif p_dataset='deals' then
    report_key:='deals_status_builder'; available:=array['count'];
    if not coalesce(private.crm_allowed(p_org,'deals','deals.read',false),false)
      or not coalesce(private.workspace_field_visible(p_org,'deal','status'),false)
      or not coalesce(private.workspace_field_visible(p_org,'deal','created_at'),false) then perform private.forbid(); end if;
  elsif p_dataset='quotation_approvals' then
    report_key:='quotation_approval_status_builder'; available:=array['count'];
    if not coalesce(private.crm_allowed(p_org,'quotations','quotations.read',false),false)
      or exists(select 1 from unnest(array['internal_status','status','approval_status','created_at']) f(field)
        where private.workspace_field_visible(p_org,'quotation',f.field) is not true)
      then perform private.forbid(); end if;
  elsif p_dataset='contacts_directory' then
    report_key:='contacts_directory_builder'; available:=array['count'];
    if private.crm_allowed(p_org,'contacts','contacts.read',false) is not true
      or exists(select 1 from unnest(array['id','archived_at','created_at']) f(field)
        where private.workspace_field_visible(p_org,'contact',f.field) is not true)
      then perform private.forbid(); end if;
  elsif p_dataset='companies_directory' then
    report_key:='companies_directory_builder'; available:=array['count'];
    if private.crm_allowed(p_org,'companies','companies.read',false) is not true
      or exists(select 1 from unnest(array['id','archived_at','created_at']) f(field)
        where private.workspace_field_visible(p_org,'company',f.field) is not true)
      then perform private.forbid(); end if;
  elsif p_dataset in ('leads_source','leads_owner') then
    report_key:=p_dataset; available:=array['count','converted'];
    if private.crm_allowed(p_org,'leads','leads.read',false) is not true
      or private.workspace_field_visible(p_org,'lead','created_at') is not true
      or private.workspace_field_visible(p_org,'lead',case p_dataset when 'leads_source' then 'source_id' else 'owner_id' end) is not true
      or (p_dataset='leads_source' and private.workspace_lead_source_visible(p_org) is not true)
      or ('converted'=any(p_metrics) and private.workspace_field_visible(p_org,'lead','converted_at') is not true)
      or (p_dataset='leads_owner' and private.workspace_builder_people_visible(p_org) is not true) then perform private.forbid(); end if;
  elsif p_dataset in ('deals_stage','deals_owner') then
    report_key:=p_dataset; available:=case p_dataset when 'deals_owner' then array['count','won'] else array['count'] end;
    if private.crm_allowed(p_org,'deals','deals.read',false) is not true
      or private.workspace_field_visible(p_org,'deal','created_at') is not true
      or private.workspace_field_visible(p_org,'deal',case p_dataset when 'deals_stage' then 'stage_id' else 'owner_id' end) is not true
      or ((p_dataset='deals_stage' or 'won'=any(p_metrics)) and private.workspace_field_visible(p_org,'deal','status') is not true)
      or (p_dataset='deals_owner' and private.workspace_builder_people_visible(p_org) is not true) then perform private.forbid(); end if;
  elsif p_dataset='products_status' then
    report_key:=p_dataset; available:=array['count'];
    if private.crm_allowed(p_org,'products','products.read',false) is not true
      or exists(select 1 from unnest(array['status','created_at']) f(field)
        where private.workspace_field_visible(p_org,'product',f.field) is not true) then perform private.forbid(); end if;
  elsif p_dataset='activities' then
    report_key:='activities'; available:=array['total','completed','overdue'];
    if not coalesce(private.crm_allowed(p_org,'activities','activities.read',false),false)
      or not private.workspace_field_visible(p_org,'activity','type')
      or not private.workspace_field_visible(p_org,'activity','created_at')
      or (p_metrics && array['completed','overdue'] and not private.workspace_field_visible(p_org,'activity','status'))
      or ('overdue'=any(p_metrics) and not private.workspace_field_visible(p_org,'activity','due_at')) then perform private.forbid(); end if;
  else
    raise exception 'Invalid custom report dataset' using errcode='22023';
  end if;
  if exists(select 1 from unnest(p_metrics) k(value) where k.value is null or not (k.value=any(available)))
    or cardinality(p_metrics)<>(select count(distinct k.value) from unnest(p_metrics) k(value))
    then raise exception 'Invalid custom report metrics' using errcode='22023'; end if;
  return report_key;
end;
$function$;
CREATE OR REPLACE FUNCTION public.preview_workspace_custom_report(p_org uuid, p_dataset text, p_metrics text[], p_start date, p_end date)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare report_key text; source jsonb;
begin
  report_key:=private.workspace_validate_builder_definition(p_org,p_dataset,p_metrics,p_start,p_end);
  if report_key='deals_status_builder' then
    return jsonb_build_object('truncated',false,'rows',coalesce((
      select jsonb_agg(jsonb_build_object('label',g.status,'values',jsonb_build_object('count',g.n))
        order by array_position(array['open','won','lost'],g.status))
      from private.workspace_deal_builder_counts(p_org,p_start,p_end,false) g
    ),'[]'::jsonb));
  elsif report_key='quotation_approval_status_builder' then
    -- Each current base quotation appears once. Approval-only access is not a
    -- broader read scope here, and no customer response or financial field is used.
    return jsonb_build_object('truncated',false,'rows',coalesce((
      select jsonb_agg(jsonb_build_object('label',g.internal_status,'values',jsonb_build_object('count',g.n))
        order by array_position(array['draft','pending_approval','changes_requested','approved','rejected'],g.internal_status))
      from (select q.internal_status,count(*) as n from public.quotations q
        where q.organization_id=p_org and q.deleted_at is null
          and q.internal_status in ('draft','pending_approval','changes_requested','approved','rejected')
          and q.created_at>=(p_start::timestamp at time zone 'UTC')
          and q.created_at<((p_end+1)::timestamp at time zone 'UTC')
          and private.can_scope(p_org,'reports.read',q.owner_id)
          and private.crm_can(p_org,'quotations','quotations.read',q.owner_id,false)
        group by q.internal_status) g
    ),'[]'::jsonb));
  elsif report_key='contacts_directory_builder' then
    return jsonb_build_object('truncated',false,'rows',coalesce((
      select jsonb_agg(jsonb_build_object('label',g.state,'values',jsonb_build_object('count',g.n)) order by g.state)
      from (select case when c.archived_at is null then 'active' else 'archived' end as state,count(*) as n
        from public.contacts c where c.organization_id=p_org and c.deleted_at is null
          and c.created_at>=(p_start::timestamp at time zone 'UTC')
          and c.created_at<((p_end+1)::timestamp at time zone 'UTC')
          and private.can_scope(p_org,'reports.read',c.owner_id)
          and private.crm_can(p_org,'contacts','contacts.read',c.owner_id,false)
        group by 1) g
    ),'[]'::jsonb));
  elsif report_key='companies_directory_builder' then
    return jsonb_build_object('truncated',false,'rows',coalesce((
      select jsonb_agg(jsonb_build_object('label',g.state,'values',jsonb_build_object('count',g.n)) order by g.state)
      from (select case when c.archived_at is null then 'active' else 'archived' end as state,count(*) as n
        from public.companies c where c.organization_id=p_org and c.deleted_at is null
          and c.created_at>=(p_start::timestamp at time zone 'UTC')
          and c.created_at<((p_end+1)::timestamp at time zone 'UTC')
          and private.can_scope(p_org,'reports.read',c.owner_id)
          and private.crm_can(p_org,'companies','companies.read',c.owner_id,false)
        group by 1) g
    ),'[]'::jsonb));
  elsif report_key in ('leads_source','leads_owner','deals_stage','deals_owner','products_status') then
    return (with base as (
      select coalesce(s.name,'—') label,count(*) n,count(*) filter(where l.converted_at is not null) extra
       from public.leads l left join public.lead_sources s on s.organization_id=l.organization_id and s.id=l.source_id
       where report_key='leads_source' and l.organization_id=p_org and l.deleted_at is null
        and l.created_at>=(p_start::timestamp at time zone 'UTC') and l.created_at<((p_end+1)::timestamp at time zone 'UTC')
        and private.workspace_report_row_visible(p_org,'leads','leads.read',l.owner_id) group by 1
      union all
      select max(coalesce(nullif(btrim(u.full_name),''),'—')),count(*),count(*) filter(where l.converted_at is not null)
       from public.leads l left join public.profiles u on u.id=l.owner_id
       where report_key='leads_owner' and l.organization_id=p_org and l.deleted_at is null
        and l.created_at>=(p_start::timestamp at time zone 'UTC') and l.created_at<((p_end+1)::timestamp at time zone 'UTC')
        and private.workspace_report_row_visible(p_org,'leads','leads.read',l.owner_id) group by l.owner_id
      union all
      select max(q.name||' · '||s.name),count(*),0
       from public.deals d join public.pipeline_stages s on s.organization_id=d.organization_id and s.id=d.stage_id
        join public.pipelines q on q.organization_id=d.organization_id and q.id=d.pipeline_id
       where report_key='deals_stage' and d.organization_id=p_org and d.deleted_at is null
        and d.created_at>=(p_start::timestamp at time zone 'UTC') and d.created_at<((p_end+1)::timestamp at time zone 'UTC')
        and private.workspace_report_row_visible(p_org,'deals','deals.read',d.owner_id) group by d.stage_id
      union all
      select max(coalesce(nullif(btrim(u.full_name),''),'—')),count(*),count(*) filter(where d.status='won')
       from public.deals d left join public.profiles u on u.id=d.owner_id
       where report_key='deals_owner' and d.organization_id=p_org and d.deleted_at is null
        and d.created_at>=(p_start::timestamp at time zone 'UTC') and d.created_at<((p_end+1)::timestamp at time zone 'UTC')
        and private.workspace_report_row_visible(p_org,'deals','deals.read',d.owner_id) group by d.owner_id
      union all
      select x.status::text,count(*),0 from public.products x
       where report_key='products_status' and x.organization_id=p_org and x.deleted_at is null
        and x.created_at>=(p_start::timestamp at time zone 'UTC') and x.created_at<((p_end+1)::timestamp at time zone 'UTC')
        and private.workspace_report_row_visible(p_org,'products','products.read',x.owner_id) group by 1
     )
     select jsonb_build_object('truncated',(select count(*)>50 from base),'rows',coalesce((
       select jsonb_agg(jsonb_build_object('label',left(g.label,250),'values',(select jsonb_object_agg(k.value,case when k.value='count' then g.n else g.extra end)
        from unnest(p_metrics) k(value))) order by g.n desc,g.label) from (select * from base order by n desc,label limit 50) g),'[]'::jsonb)));
  end if;
  source:=public.crm_report(p_org,report_key,(p_start::timestamp at time zone 'UTC'),
    ((p_end+1)::timestamp at time zone 'UTC')-interval '1 microsecond','{}'::jsonb)->'rows';
  if source is null or jsonb_typeof(source)<>'array' then return null; end if;
  return jsonb_build_object('truncated',jsonb_array_length(source)>50,'rows',coalesce((
    select jsonb_agg(jsonb_build_object('label',a.row->>'label','values',(
      select jsonb_object_agg(k.value,a.row->k.value) from unnest(p_metrics) k(value))) order by a.ord)
    from (select row,ord from jsonb_array_elements(source) with ordinality j(row,ord) limit 50) a
  ),'[]'::jsonb));
end;
$function$;
alter table private.workspace_builder_definitions drop constraint workspace_builder_definitions_dataset_check;
alter table private.workspace_builder_definitions add constraint workspace_builder_definitions_dataset_check check(dataset in
 ('leads','activities','deals','quotation_approvals','contacts_directory','companies_directory','leads_source','leads_owner','deals_stage','deals_owner','products_status'));
alter table private.workspace_builder_definitions drop constraint workspace_builder_definitions_metrics_by_dataset_check;
alter table private.workspace_builder_definitions add constraint workspace_builder_definitions_metrics_by_dataset_check check(
 array_ndims(metrics)=1 and cardinality(metrics) between 1 and 3 and array_position(metrics,null) is null and metrics<@case
  when dataset='activities' then array['total','completed','overdue'] when dataset in ('leads_source','leads_owner') then array['count','converted']
  when dataset='deals_owner' then array['count','won'] else array['count'] end);

-- Dashboard panels may also keep a row limit and a list of number cards to leave out.
CREATE OR REPLACE FUNCTION private.workspace_dashboard_panel_option_valid(p_option jsonb)
 RETURNS boolean
 LANGUAGE plpgsql
 IMMUTABLE
 SET search_path TO ''
AS $function$
begin
  if jsonb_typeof(p_option) is distinct from 'object' then return false; end if;
  if p_option-array['title','chart','legend','metric','days','who','target','warn','compare','rows','skip']<>'{}'::jsonb then return false; end if;
  if p_option ? 'title' and (jsonb_typeof(p_option->'title')<>'string' or char_length(p_option->>'title') not between 1 and 60) then return false; end if;
  if p_option ? 'chart' and coalesce(p_option->>'chart','') not in ('bar','stacked','line','donut','funnel','table') then return false; end if;
  if p_option ? 'legend' and jsonb_typeof(p_option->'legend')<>'boolean' then return false; end if;
  if p_option ? 'compare' and jsonb_typeof(p_option->'compare')<>'boolean' then return false; end if;
  if p_option ? 'metric' and coalesce(p_option->>'metric','') not in ('count','value') then return false; end if;
  if p_option ? 'days' and (jsonb_typeof(p_option->'days')<>'number' or p_option->>'days' not in ('7','30','90','365')) then return false; end if;
  if p_option ? 'who' and (jsonb_typeof(p_option->'who')<>'string'
    or p_option->>'who' !~ '^(owner|team|department):[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$') then return false; end if;
  if p_option ? 'target' then
    if jsonb_typeof(p_option->'target')<>'number' then return false; end if;
    if (p_option->>'target')::numeric<=0 or (p_option->>'target')::numeric>1000000000000 then return false; end if;
  end if;
  if p_option ? 'warn' then
    if jsonb_typeof(p_option->'warn')<>'number' or not (p_option ? 'target') then return false; end if;
    if (p_option->>'warn')::numeric not between 1 and 99 or (p_option->>'warn')::numeric<>trunc((p_option->>'warn')::numeric) then return false; end if;
  end if;
  if p_option ? 'rows' and (jsonb_typeof(p_option->'rows')<>'number' or p_option->>'rows' not in ('3','5','10')) then return false; end if;
  if p_option ? 'skip' then
    if jsonb_typeof(p_option->'skip')<>'array' then return false; end if;
    if jsonb_array_length(p_option->'skip') not between 1 and 12 or exists(select 1 from jsonb_array_elements(p_option->'skip') e(value)
      where jsonb_typeof(e.value)<>'string' or e.value#>>'{}' !~ '^[A-Za-z_]{1,40}$') then return false; end if;
  end if;
  return true;
end; $function$;

revoke all on function private.workspace_builder_people_visible(uuid),public.workspace_employee_sign_ins(uuid,uuid,integer,integer),
 public.workspace_marketing_report(uuid,text,date,date) from public,anon,authenticated,service_role;
grant execute on function public.workspace_employee_sign_ins(uuid,uuid,integer,integer),public.workspace_marketing_report(uuid,text,date,date) to authenticated;
