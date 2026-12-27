-- Add count-only active/archived directory reports grouped by current state of records created in selected UTC dates.
create or replace function private.workspace_validate_builder_definition(p_org uuid,p_dataset text,p_metrics text[],p_start date,p_end date)
returns text language plpgsql stable security definer set search_path='' as $validate$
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
$validate$;
create or replace function public.preview_workspace_custom_report(p_org uuid,p_dataset text,p_metrics text[],p_start date,p_end date)
returns jsonb language plpgsql stable security definer set search_path='' as $preview$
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
$preview$;

-- Existing named definitions and their metrics remain valid; two count-only directory datasets are added.
alter table private.workspace_builder_definitions
  drop constraint workspace_builder_definitions_dataset_check,
  drop constraint workspace_builder_definitions_metrics_by_dataset_check,
  add constraint workspace_builder_definitions_dataset_check check(dataset in ('leads','activities','deals','quotation_approvals','contacts_directory','companies_directory')),
  add constraint workspace_builder_definitions_metrics_by_dataset_check
    check(array_ndims(metrics)=1 and cardinality(metrics) between 1 and 3 and array_position(metrics,null) is null
      and ((dataset in ('leads','deals','quotation_approvals','contacts_directory','companies_directory') and metrics=array['count'])
      or (dataset='activities' and metrics<@array['total','completed','overdue'])));
