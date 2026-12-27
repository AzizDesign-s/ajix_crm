-- Follows 13440. Reports, the dashboard, search and similar functions read whole tables themselves and checked
-- access on every row with crm_can(). They now ask once per query whose records the person may read, and compare
-- the owner with that answer. Who may read what is unchanged.

-- The owners whose records this person may read. The zero ID stands for "everyone, and records without an owner".
create function private.owner_filter(p_org uuid,p_module text,p_permission text) returns uuid[]
language plpgsql stable security definer set search_path='' as $$
declare scope public.record_scope; me uuid:=(select auth.uid());
begin
 if private.org_can_read(p_org) is not true or private.module_enabled(p_org,p_module) is not true then return '{}'; end if;
 scope:=private.permission_scope(p_org,p_permission);
 if scope is null then return '{}'; end if;
 if scope='all' then return array['00000000-0000-0000-0000-000000000000'::uuid]; end if;
 if scope<>'team' then return array[me]; end if;
 return array[me]||array(select o.user_id from public.organization_memberships m
  join public.organization_memberships o on o.organization_id=m.organization_id and o.team_id=m.team_id
  where m.organization_id=p_org and m.user_id=me);
end; $$;

-- The same for reports: the record scope, narrowed by the reports scope.
create function private.report_owner_filter(p_org uuid,p_module text,p_permission text) returns uuid[]
language plpgsql stable security definer set search_path='' as $$
declare everyone constant uuid:='00000000-0000-0000-0000-000000000000'; records uuid[]; reports uuid[]; scope public.record_scope;
begin
 records:=private.owner_filter(p_org,p_module,p_permission);
 if p_module='quotations' then records:=records||private.owner_filter(p_org,'quotations','quotations.approve'); end if;
 scope:=private.permission_scope(p_org,'reports.read');
 if scope is null then return '{}'; end if;
 if scope='all' then return records; end if;
 reports:=array[(select auth.uid())];
 if scope='team' then
  reports:=reports||array(select o.user_id from public.organization_memberships m
   join public.organization_memberships o on o.organization_id=m.organization_id and o.team_id=m.team_id
   where m.organization_id=p_org and m.user_id=(select auth.uid()));
 end if;
 if everyone=any(records) then return reports; end if;
 return array(select unnest(records) intersect select unnest(reports));
end; $$;

-- Not a security definer and without a search path, so that PostgreSQL can fold it into the query.
create function private.owner_in(p_owners uuid[],p_owner uuid) returns boolean
language sql immutable as $$
 select '00000000-0000-0000-0000-000000000000'::pg_catalog.uuid operator(pg_catalog.=) any(p_owners)
  or coalesce(p_owner operator(pg_catalog.=) any(p_owners),false)
$$;

revoke all on function private.owner_filter(uuid,text,text),private.report_owner_filter(uuid,text,text),private.owner_in(uuid[],uuid) from public,anon,authenticated,service_role;

-- Swaps the per-row check in the read-only functions. Everything else in them stays as it is, and the migration
-- stops if a function is missing or no longer contains the check.
do $do$
declare f text; def text; changed text; n bigint;
 arg constant text:='\s*([^(),]+?)\s*';
begin
 foreach f in array array[
  'private.company_archive_restore_block',
  'private.contact_archive_restore_block',
  'private.crm_dashboard_unranked',
  'private.crm_report',
  'private.lead_duplicate_visible',
  'private.record_comment_history',
  'private.workspace_added_report',
  'private.workspace_bookmark_label',
  'private.workspace_deal_builder_counts',
  'private.workspace_deal_competitors_allowed',
  'private.workspace_lead_round_robin_scoped',
  'private.workspace_lead_suggestion',
  'private.workspace_ranked_deal_leaderboard',
  'private.workspace_task_attachment_access',
  'public.global_search',
  'public.preview_workspace_custom_report',
  'public.preview_workspace_schedule_targets',
  'public.workspace_activity_detail',
  'public.workspace_activity_labels',
  'public.workspace_activity_rows',
  'public.workspace_activity_search',
  'public.workspace_approval_inbox',
  'public.workspace_approval_inbox_filtered',
  'public.workspace_archived_companies',
  'public.workspace_archived_contacts',
  'public.workspace_archived_leads',
  'public.workspace_branch_sales_targets',
  'public.workspace_calendar_availability',
  'public.workspace_campaign_performance',
  'public.workspace_campaign_spend_summary',
  'public.workspace_company_archive_state',
  'public.workspace_company_commercial_history',
  'public.workspace_contact_archive_state',
  'public.workspace_currency_forecast',
  'public.workspace_dashboard_deal_averages',
  'public.workspace_dashboard_directory_counts',
  'public.workspace_dashboard_panel',
  'public.workspace_dashboard_performance_panel',
  'public.workspace_dashboard_quotation_approval_counts',
  'public.workspace_dashboard_unqualified_leads',
  'public.workspace_deleted_directory',
  'public.workspace_deleted_records',
  'public.workspace_department_sales_targets',
  'public.workspace_directory_duplicate_review',
  'public.workspace_email_recipient_check',
  'public.workspace_email_recipient_options',
  'public.workspace_fiscal_sales_targets',
  'public.workspace_lead_age',
  'public.workspace_lead_temperature',
  'public.workspace_marketing_report',
  'public.workspace_monthly_target_forecast',
  'public.workspace_my_meeting_invitations',
  'public.workspace_personal_target_forecast',
  'public.workspace_pipeline_insight',
  'public.workspace_pipeline_stage_timing',
  'public.workspace_quotation_email_preflight',
  'public.workspace_quotation_internal_note',
  'public.workspace_quotation_list_prices',
  'public.workspace_quotation_summary',
  'public.workspace_related_records',
  'public.workspace_task_history',
  'public.workspace_team_sales_targets',
  'public.workspace_utm_attribution_summary'
 ] loop
  select count(*),min(pg_catalog.pg_get_functiondef(p.oid)) into n,def from pg_catalog.pg_proc p
   join pg_catalog.pg_namespace s on s.oid=p.pronamespace
   where s.nspname||'.'||p.proname=f and p.provolatile='s' and p.prosecdef;
  if n<>1 then raise exception 'Expected one read-only function %, found %',f,n; end if;
  changed:=regexp_replace(def,'private\.crm_can\s*\(\s*p_org\s*,'||arg||','||arg||',\s*([a-z_]+\.owner_id)\s*,\s*false\s*\)',
   'private.owner_in((select private.owner_filter(p_org,\1,\2)),\3)','g');
  changed:=regexp_replace(changed,'private\.workspace_report_row_visible\s*\(\s*p_org\s*,'||arg||','||arg||',\s*([a-z_]+\.owner_id)\s*\)',
   'private.owner_in((select private.report_owner_filter(p_org,\1,\2)),\3)','g');
  if changed=def then raise exception 'No access check found in %',f; end if;
  execute changed;
 end loop;
end; $do$;
