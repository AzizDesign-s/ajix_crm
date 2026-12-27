-- Gate dashboard Deal metrics by their actual current field dependencies.
create or replace function private.workspace_dashboard_field_projection(p_org uuid,p_data jsonb)
returns jsonb language plpgsql stable security invoker set search_path='' as $$
declare
  v_data jsonb := p_data;
  v_status boolean := private.workspace_field_visible(p_org,'deal','status') is true;
  v_currency boolean := private.workspace_field_visible(p_org,'deal','currency') is true;
  v_value boolean := private.workspace_field_visible(p_org,'deal','value') is true and v_status and v_currency;
  v_won_date boolean := private.workspace_field_visible(p_org,'deal','won_at') is true;
  v_lost_date boolean := private.workspace_field_visible(p_org,'deal','lost_at') is true;
  v_stage boolean := private.workspace_field_visible(p_org,'deal','stage_id') is true;
  v_probability boolean := private.workspace_field_visible(p_org,'deal','probability') is true and v_stage;
  v_owner boolean := private.workspace_field_visible(p_org,'deal','owner_id');
begin
  if not v_value then
    v_data := jsonb_set(v_data,'{deals}',(v_data->'deals') - array['won_value','pipeline_value','weighted_value']);
    v_data := jsonb_set(v_data,'{pipeline_by_stage}',coalesce((select jsonb_agg(x - 'value') from jsonb_array_elements(v_data->'pipeline_by_stage') x),'[]'::jsonb));
    v_data := jsonb_set(v_data,'{won_trend}','[]'::jsonb);
  elsif not v_probability then
    v_data := jsonb_set(v_data,'{deals}',(v_data->'deals') - 'weighted_value');
  end if;
  -- The dashboard's status counts, monetary totals and time/stage groups
  -- disclose only dependencies the member may currently read.
  if not v_status then
    v_data := jsonb_set(v_data,'{deals}',(v_data->'deals') - array['active','won','lost']);
  else
    if not v_won_date then
      v_data := jsonb_set(v_data,'{deals}',(v_data->'deals') - array['won','won_value']);
    end if;
    if not v_lost_date then
      v_data := jsonb_set(v_data,'{deals}',(v_data->'deals') - 'lost');
    end if;
  end if;
  if not v_status or not v_won_date then
    v_data := jsonb_set(v_data,'{won_trend}','[]'::jsonb);
  end if;
  if not v_status or not v_stage then
    v_data := jsonb_set(v_data,'{pipeline_by_stage}','[]'::jsonb);
  end if;
  if not v_value or not v_owner then v_data := jsonb_set(v_data,'{leaderboard}','[]'::jsonb); end if;
  -- A generated name cannot be displayed if any component is hidden.
  v_data := jsonb_set(v_data,'{recent}',coalesce((select jsonb_agg(x) from jsonb_array_elements(v_data->'recent') x where
    (x->>'type'='lead' and private.workspace_field_visible(p_org,'lead','full_name'))
    or (x->>'type'='deal' and private.workspace_field_visible(p_org,'deal','name'))
    or (x->>'type'='quotation' and private.workspace_field_visible(p_org,'quotation','quote_number') and private.workspace_field_visible(p_org,'quotation','title'))
  ),'[]'::jsonb));
  -- Preserve all independent dashboard metrics; hidden sources are omitted as
  -- a group rather than presenting per-source totals to an unauthorized role.
  if private.workspace_lead_source_visible(p_org) is not true then
    v_data := jsonb_set(v_data,'{lead_sources}','[]'::jsonb);
  end if;
  return v_data;
end; $$;
revoke all on function private.workspace_dashboard_field_projection(uuid,jsonb) from public,anon,authenticated,service_role;
grant execute on function private.workspace_dashboard_field_projection(uuid,jsonb) to authenticated;

-- Keep account layout authorization aligned with the page and dashboard projection.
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
    (10,'won-trend',v.deal_won),(11,'recent',v.leads or v.deals or v.quotations)
  ) w(priority,id,allowed);
$$;
revoke all on function private.workspace_dashboard_widget_ids(uuid) from public,anon,authenticated,service_role;

