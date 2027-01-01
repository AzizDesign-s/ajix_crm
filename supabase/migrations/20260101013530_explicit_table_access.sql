-- Table access used to come from the provider's default grants. Projects created
-- without those defaults (the hosted development project) refused signed-in reads.
-- This states the access the application uses. Row level security still decides
-- which rows each person sees. Nothing is granted to anon.

-- Tables with a read policy for signed-in people.
grant select on table
  public.attachments,
  public.audit_logs,
  public.automation_executions,
  public.automation_workflows,
  public.background_jobs,
  public.custom_field_definitions,
  public.deal_products,
  public.deal_stage_history,
  public.departments,
  public.duplicate_candidates,
  public.email_logs,
  public.email_templates,
  public.feature_flags,
  public.field_permissions,
  public.invitations,
  public.lead_conversions,
  public.lead_sources,
  public.lead_statuses,
  public.module_activation_history,
  public.notes,
  public.notification_preferences,
  public.notification_templates,
  public.organization_feature_flags,
  public.organization_memberships,
  public.organization_module_entitlements,
  public.organization_roles,
  public.organization_settings,
  public.permissions,
  public.pipeline_stages,
  public.pipelines,
  public.platform_permissions,
  public.platform_role_permissions,
  public.platform_roles,
  public.platform_settings,
  public.platform_users,
  public.product_categories,
  public.profiles,
  public.role_permissions,
  public.saved_views,
  public.tags,
  public.teams,
  public.usage_records,
  public.web_forms,
  public.webhook_events
to authenticated;

-- Writes the application makes directly, each covered by a policy.
grant insert on table
  public.activities,
  public.automation_workflows,
  public.campaigns,
  public.custom_field_definitions,
  public.deal_products,
  public.email_logs,
  public.email_templates,
  public.feature_flags,
  public.integration_configurations,
  public.lead_sources,
  public.lead_statuses,
  public.meta_page_connections,
  public.organization_feature_flags,
  public.pipeline_stages,
  public.platform_settings,
  public.product_categories,
  public.saved_views,
  public.tags,
  public.web_forms
to authenticated;

grant update on table
  public.activities,
  public.automation_workflows,
  public.campaigns,
  public.custom_field_definitions,
  public.email_templates,
  public.feature_flags,
  public.invitations,
  public.lead_sources,
  public.lead_statuses,
  public.modules,
  public.organization_feature_flags,
  public.pipeline_stages,
  public.platform_announcements,
  public.platform_settings,
  public.quotations,
  public.support_tickets,
  public.web_forms
to authenticated;

grant delete on table
  public.automation_workflows,
  public.deal_products,
  public.email_templates,
  public.meta_page_connections,
  public.organization_feature_flags,
  public.saved_views
to authenticated;

-- The background worker and invoice PDF read these with the server key.
grant select on table
  public.companies,
  public.contacts,
  public.deals,
  public.email_templates,
  public.leads,
  public.organizations,
  public.platform_settings,
  public.quotations
to service_role;

grant insert on table
  public.email_logs
to service_role;
