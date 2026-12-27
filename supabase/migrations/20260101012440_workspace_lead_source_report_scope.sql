-- A role that hides the Lead source association must not infer it through
-- aggregation labels/counts or a caller-supplied source UUID predicate.
create function private.workspace_lead_source_visible(p_org uuid)
returns boolean language sql stable security definer set search_path='' as $$
  select private.workspace_field_visible(p_org,'lead','source_id')
    and private.workspace_field_visible(p_org,'lead','source')
    and private.workspace_field_visible(p_org,'lead','source_key')
    and private.workspace_field_visible(p_org,'lead','source_name')
$$;
revoke all on function private.workspace_lead_source_visible(uuid) from public,anon,authenticated,service_role;
-- The existing dashboard projection runs as invoker; this read-only helper
-- reveals only the caller's existing field permission, never record values.
grant execute on function private.workspace_lead_source_visible(uuid) to authenticated;

-- The Won/Lost report groups by the actual, potentially sensitive loss reason.
-- This gate also covers direct PostgREST requests, not only the page or CSV route.
create or replace function public.crm_report(p_org uuid,p_report text,p_from timestamptz,p_to timestamptz,p_filters jsonb default '{}'::jsonb)
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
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
  return private.crm_report(p_org,p_report,p_from,p_to,p_filters);
end;
$$;

create or replace function private.workspace_dashboard_field_projection(p_org uuid,p_data jsonb)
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
  -- Preserve all independent dashboard metrics; hidden sources are omitted as
  -- a group rather than presenting per-source totals to an unauthorized role.
  if private.workspace_lead_source_visible(p_org) is not true then
    v_data := jsonb_set(v_data,'{lead_sources}','[]'::jsonb);
  end if;
  return v_data;
end; $$;
revoke all on function private.workspace_dashboard_field_projection(uuid,jsonb) from public,anon,authenticated,service_role;
grant execute on function private.workspace_dashboard_field_projection(uuid,jsonb) to authenticated;
