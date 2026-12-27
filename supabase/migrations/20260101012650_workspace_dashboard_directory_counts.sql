-- Current active directory totals, using existing module, field and record authorization.
create function public.workspace_dashboard_directory_counts(p_org uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare contact_count bigint; company_count bigint;
begin
  if private.crm_allowed(p_org,'dashboard','dashboard.read',false) is not true
    or private.has_full_workspace_membership(p_org) is not true then perform private.forbid(); end if;
  if private.crm_allowed(p_org,'contacts','contacts.read',false) is true
    and private.workspace_field_visible(p_org,'contact','id') is true
    and private.workspace_field_visible(p_org,'contact','archived_at') is true then
    select count(*) into contact_count from public.contacts c where c.organization_id=p_org
      and c.deleted_at is null and c.archived_at is null and private.crm_can(p_org,'contacts','contacts.read',c.owner_id,false);
  end if;
  if private.crm_allowed(p_org,'companies','companies.read',false) is true
    and private.workspace_field_visible(p_org,'company','id') is true
    and private.workspace_field_visible(p_org,'company','archived_at') is true then
    select count(*) into company_count from public.companies c where c.organization_id=p_org
      and c.deleted_at is null and c.archived_at is null and private.crm_can(p_org,'companies','companies.read',c.owner_id,false);
  end if;
  return jsonb_build_object('contacts',contact_count,'companies',company_count);
end; $$;
revoke all on function public.workspace_dashboard_directory_counts(uuid) from public,anon,authenticated,service_role;
grant execute on function public.workspace_dashboard_directory_counts(uuid) to authenticated;

create or replace function private.workspace_dashboard_widget_ids(p_org uuid)
returns text[] language sql stable security definer set search_path='' as $$
  with access_flags as (
    select coalesce(private.crm_allowed(p_org,'dashboard','dashboard.read',false),false) dashboard,
           coalesce(private.crm_allowed(p_org,'leads','leads.read',false),false) leads,
           coalesce(private.crm_allowed(p_org,'deals','deals.read',false),false) deals,
           coalesce(private.crm_allowed(p_org,'quotations','quotations.read',false),false) quotations,
           coalesce(private.crm_allowed(p_org,'activities','activities.read',false),false) activities
  ), visible as (
    select access_flags.*,
      deals and private.workspace_field_visible(p_org,'deal','status') is true deal_active,
      deals and not exists (
        select 1 from unnest(array['status','value','currency','stage_id']) f(name)
        where private.workspace_field_visible(p_org,'deal',f.name) is not true
      ) deal_pipeline,
      deals and not exists (
        select 1 from unnest(array['status','value','currency','won_at']) f(name)
        where private.workspace_field_visible(p_org,'deal',f.name) is not true
      ) deal_won,
      leads and not exists (
        select 1 from unnest(array['source_id','source','source_key','source_name']) f(name)
        where not private.workspace_field_visible(p_org,'lead',f.name)
      ) lead_sources,
      deals and private.permission_scope(p_org,'deals.read') in ('team','all')
        and not exists (
          select 1 from unnest(array['value','currency','owner_id','status','won_at']) f(name)
          where not private.workspace_field_visible(p_org,'deal',f.name)
        )
        and private.workspace_field_visible(p_org,'profile','full_name')
        and private.workspace_field_visible(p_org,'employee','full_name') leaderboard
    from access_flags
  )
  select coalesce(array_agg(w.id order by w.priority) filter(where v.dashboard and w.allowed),array[]::text[])
  from visible v cross join lateral(values
    (1,'lead-metrics',v.leads),(2,'deal-metrics',v.deal_active),(3,'quote-metrics',v.quotations),
    (4,'activity-metrics',v.activities),(5,'pipeline',v.deal_pipeline),(6,'agenda',v.activities),
    (7,'lead-status',v.leads),(8,'lead-sources',v.lead_sources),(9,'leaderboard',v.leaderboard),
    (10,'won-trend',v.deal_won),(11,'recent',v.leads or v.deals or v.quotations),
    (12,'directory-metrics',(private.crm_allowed(p_org,'contacts','contacts.read',false) is true and private.workspace_field_visible(p_org,'contact','id') is true and private.workspace_field_visible(p_org,'contact','archived_at') is true) or (private.crm_allowed(p_org,'companies','companies.read',false) is true and private.workspace_field_visible(p_org,'company','id') is true and private.workspace_field_visible(p_org,'company','archived_at') is true))
  ) w(priority,id,allowed);
$$;
revoke all on function private.workspace_dashboard_widget_ids(uuid) from public,anon,authenticated,service_role;


create or replace function private.workspace_dashboard_all_widget_ids()
returns text[] language sql immutable set search_path='' as $$
  select array['lead-metrics','deal-metrics','quote-metrics','activity-metrics','pipeline','agenda','lead-status','lead-sources','leaderboard','won-trend','recent','directory-metrics']::text[];
$$;
revoke all on function private.workspace_dashboard_all_widget_ids() from public,anon,authenticated,service_role;

create or replace function private.workspace_dashboard_layout_shape_valid(p_layout jsonb)
returns boolean language plpgsql immutable set search_path='' as $$
begin
  if p_layout is null or octet_length(p_layout::text)>1024 or jsonb_typeof(p_layout)<>'object' then return false; end if;
  return (p_layout-array['order','hidden','wide'])='{}'::jsonb
    and (p_layout ?& array['order','hidden'])
    and jsonb_typeof(p_layout->'order')='array' and jsonb_typeof(p_layout->'hidden')='array'
    and (not(p_layout ? 'wide') or jsonb_typeof(p_layout->'wide')='array');
end; $$;
revoke all on function private.workspace_dashboard_layout_shape_valid(jsonb) from public,anon,authenticated,service_role;

create or replace function private.workspace_dashboard_layout_valid(p_layout jsonb,p_ids text[])
returns boolean language plpgsql immutable set search_path='' as $$
begin
  if not private.workspace_dashboard_layout_shape_valid(p_layout) then return false; end if;
  return jsonb_array_length(p_layout->'order')<=12 and jsonb_array_length(p_layout->'hidden')<=12
    and (p_layout->'order') <@ to_jsonb(p_ids) and (p_layout->'hidden') <@ to_jsonb(p_ids)
    and (not (p_layout ? 'wide') or (jsonb_array_length(p_layout->'wide')<=12 and (p_layout->'wide') <@ to_jsonb(p_ids)));
end; $$;
revoke all on function private.workspace_dashboard_layout_valid(jsonb,text[]) from public,anon,authenticated,service_role;

