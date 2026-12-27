-- 13340 worked out the standard panels again for every optional panel, which made each dashboard save
-- about six times slower. Same result, with the standard panels worked out once.
create or replace function private.workspace_dashboard_widget_ids(p_org uuid)
returns text[] language plpgsql stable security definer set search_path='' as $$
declare ids text[]:=private.workspace_dashboard_core_widget_ids(p_org);
begin
  if 'leaderboard'=any(ids) then
    ids:=ids||array['employee-performance','team-performance','department-performance'];
    if private.crm_allowed(p_org,'team','team.read',false) is true then ids:=ids||'branch-performance'::text; end if;
  end if;
  if 'lead-metrics'=any(ids) and private.crm_allowed(p_org,'marketing','marketing.read',false) is true
    and private.workspace_field_visible(p_org,'lead','campaign_id') is true
    and private.workspace_field_visible(p_org,'lead','created_at') is true
    and private.workspace_field_visible(p_org,'lead','converted_at') is true then
    ids:=ids||'campaign-performance'::text;
  end if;
  return ids;
end; $$;
revoke all on function private.workspace_dashboard_widget_ids(uuid) from public,anon,authenticated,service_role;
