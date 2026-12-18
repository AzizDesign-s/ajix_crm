-- AJIX CRM — 0700 Row Level Security. Every table has RLS enabled. Platform
-- staff never see customer CRM records except through an approved, unexpired
-- support access grant. Writes to state-machine tables happen only through
-- SECURITY DEFINER workflow functions (no direct write policies).

do $$
declare
  t text;
begin
  for t in
    select tablename from pg_tables where schemaname = 'public'
  loop
    execute format('alter table public.%I enable row level security', t);
  end loop;
end $$;

-- Anonymous visitors never read tables directly.
revoke all on all tables in schema public from anon;

-- ---------------------------------------------------------------------------
-- Helper: standard owner-scoped CRM policies
-- ---------------------------------------------------------------------------

create or replace function private.apply_owner_policies(p_table text, p_module text, p_prefix text, p_support boolean default true)
returns void
language plpgsql
set search_path = ''
as $$
begin
  execute format(
    'create policy %I on public.%I for select to authenticated using ((private.crm_can(organization_id, %L, %L, owner_id, false)) %s)',
    p_table || '_select', p_table, p_module, p_prefix || '.read',
    case when p_support then format('or private.has_support_access(organization_id, %L)', p_module) else '' end);
  execute format(
    'create policy %I on public.%I for insert to authenticated with check (private.crm_can(organization_id, %L, %L, owner_id, true))',
    p_table || '_insert', p_table, p_module, p_prefix || '.create');
  execute format(
    'create policy %I on public.%I for update to authenticated using (private.crm_can(organization_id, %L, %L, owner_id, true)) with check (private.crm_can(organization_id, %L, %L, owner_id, true))',
    p_table || '_update', p_table, p_module, p_prefix || '.update', p_module, p_prefix || '.update');
  execute format(
    'create policy %I on public.%I for delete to authenticated using (private.crm_can(organization_id, %L, %L, owner_id, true))',
    p_table || '_delete', p_table, p_module, p_prefix || '.delete');
end;
$$;

select private.apply_owner_policies('leads', 'leads', 'leads');
select private.apply_owner_policies('contacts', 'contacts', 'contacts');
select private.apply_owner_policies('companies', 'companies', 'companies');
select private.apply_owner_policies('deals', 'deals', 'deals');
select private.apply_owner_policies('products', 'products', 'products');
select private.apply_owner_policies('activities', 'activities', 'activities');

-- Quotations: read/update/delete scoped; inserts only through create_quotation().
create policy quotations_select on public.quotations for select to authenticated
  using (private.crm_can(organization_id, 'quotations', 'quotations.read', owner_id, false)
         or private.crm_can(organization_id, 'quotations', 'quotations.approve', owner_id, false)
         or private.has_support_access(organization_id, 'quotations'));
create policy quotations_update on public.quotations for update to authenticated
  using (private.crm_can(organization_id, 'quotations', 'quotations.update', owner_id, true))
  with check (private.crm_can(organization_id, 'quotations', 'quotations.update', owner_id, true));
create policy quotations_delete on public.quotations for delete to authenticated
  using (private.crm_can(organization_id, 'quotations', 'quotations.delete', owner_id, true) and internal_status = 'draft');

create policy quotation_versions_select on public.quotation_versions for select to authenticated
  using (exists (select 1 from public.quotations q where q.id = quotation_id));
create policy quotation_items_select on public.quotation_items for select to authenticated
  using (exists (select 1 from public.quotation_versions v where v.id = version_id));
create policy quotation_approvals_select on public.quotation_approvals for select to authenticated
  using (exists (select 1 from public.quotations q where q.id = quotation_id));
create policy quotation_responses_select on public.quotation_responses for select to authenticated
  using (exists (select 1 from public.quotations q where q.id = quotation_id));

-- Children whose visibility follows a visible parent record
create policy deal_stage_history_select on public.deal_stage_history for select to authenticated
  using (exists (select 1 from public.deals d where d.id = deal_id));

create policy deal_products_select on public.deal_products for select to authenticated
  using (exists (select 1 from public.deals d where d.id = deal_id));
create policy deal_products_write on public.deal_products for all to authenticated
  using (exists (select 1 from public.deals d where d.id = deal_id and private.crm_can(d.organization_id, 'deals', 'deals.update', d.owner_id, true)))
  with check (exists (select 1 from public.deals d where d.id = deal_id and d.organization_id = organization_id
                      and private.crm_can(d.organization_id, 'deals', 'deals.update', d.owner_id, true)));

create or replace function private.parent_visible(p_lead uuid, p_contact uuid, p_company uuid, p_deal uuid, p_quotation uuid)
returns boolean
language sql
stable
set search_path = ''
as $$
  select coalesce(
    (select true from public.leads where id = p_lead),
    (select true from public.contacts where id = p_contact),
    (select true from public.companies where id = p_company),
    (select true from public.deals where id = p_deal),
    (select true from public.quotations where id = p_quotation),
    false)
$$;

create policy notes_select on public.notes for select to authenticated
  using (private.org_can_read(organization_id) and private.parent_visible(lead_id, contact_id, company_id, deal_id, quotation_id));
create policy notes_insert on public.notes for insert to authenticated
  with check (private.org_can_write(organization_id) and owner_id = (select auth.uid())
              and private.parent_visible(lead_id, contact_id, company_id, deal_id, quotation_id));
create policy notes_update on public.notes for update to authenticated
  using (private.org_can_write(organization_id) and owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));
create policy notes_delete on public.notes for delete to authenticated
  using (private.org_can_write(organization_id)
         and (owner_id = (select auth.uid()) or private.has_permission(organization_id, 'settings.manage')));

create policy attachments_select on public.attachments for select to authenticated
  using (private.org_can_read(organization_id)
         and (private.parent_visible(lead_id, contact_id, company_id, deal_id, quotation_id)
              or (product_id is not null and exists (select 1 from public.products p where p.id = product_id))));
create policy attachments_insert on public.attachments for insert to authenticated
  with check (private.org_can_write(organization_id) and owner_id = (select auth.uid())
              and (private.parent_visible(lead_id, contact_id, company_id, deal_id, quotation_id)
                   or (product_id is not null and exists (select 1 from public.products p where p.id = product_id))));
create policy attachments_update on public.attachments for update to authenticated
  using (private.org_can_write(organization_id) and (owner_id = (select auth.uid()) or private.has_permission(organization_id, 'settings.manage')))
  with check (private.org_can_write(organization_id));

create policy lead_conversions_select on public.lead_conversions for select to authenticated
  using (exists (select 1 from public.leads l where l.id = lead_id));

create policy duplicate_candidates_select on public.duplicate_candidates for select to authenticated
  using (private.crm_allowed(organization_id, 'leads', 'leads.read', false)
         and exists (select 1 from public.leads l where l.id = record_id));

-- Configuration tables: readable by members, writable with a manage permission
create or replace function private.apply_config_policies(p_table text, p_module text, p_permission text)
returns void
language plpgsql
set search_path = ''
as $$
begin
  execute format('create policy %I on public.%I for select to authenticated using (private.org_can_read(organization_id) or private.has_support_access(organization_id, ''*''))',
    p_table || '_select', p_table);
  execute format('create policy %I on public.%I for insert to authenticated with check (private.crm_allowed(organization_id, %L, %L, true))',
    p_table || '_insert', p_table, p_module, p_permission);
  execute format('create policy %I on public.%I for update to authenticated using (private.crm_allowed(organization_id, %L, %L, true)) with check (private.crm_allowed(organization_id, %L, %L, true))',
    p_table || '_update', p_table, p_module, p_permission, p_module, p_permission);
  execute format('create policy %I on public.%I for delete to authenticated using (private.crm_allowed(organization_id, %L, %L, true))',
    p_table || '_delete', p_table, p_module, p_permission);
end;
$$;

select private.apply_config_policies('lead_statuses', 'settings', 'settings.manage');
select private.apply_config_policies('lead_sources', 'settings', 'settings.manage');
select private.apply_config_policies('pipelines', 'pipelines', 'pipelines.manage');
select private.apply_config_policies('pipeline_stages', 'pipelines', 'pipelines.manage');
select private.apply_config_policies('product_categories', 'products', 'products.update');
select private.apply_config_policies('tags', 'customization', 'customization.manage');
select private.apply_config_policies('custom_field_definitions', 'customization', 'customization.manage');
select private.apply_config_policies('email_templates', 'communication', 'communication.manage');
select private.apply_config_policies('quotation_templates', 'quotations', 'quotations.manage');
select private.apply_config_policies('campaigns', 'marketing', 'marketing.manage');
select private.apply_config_policies('departments', 'team', 'team.manage');
select private.apply_config_policies('teams', 'team', 'team.manage');

create policy record_tags_select on public.record_tags for select to authenticated
  using (private.org_can_read(organization_id));
create policy record_tags_write on public.record_tags for all to authenticated
  using (private.org_can_write(organization_id))
  with check (private.org_can_write(organization_id)
              and exists (select 1 from public.tags t where t.id = tag_id and t.organization_id = organization_id));

-- Personal records
create policy saved_views_select on public.saved_views for select to authenticated
  using (private.org_can_read(organization_id) and (user_id = (select auth.uid()) or is_shared));
create policy saved_views_write on public.saved_views for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()) and private.org_can_read(organization_id));

create policy favorites_own on public.favorites for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()) and private.org_can_read(organization_id));
create policy recently_viewed_own on public.recently_viewed for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()) and private.org_can_read(organization_id));
create policy notification_preferences_own on public.notification_preferences for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()) and private.org_can_read(organization_id));

create policy notifications_select on public.notifications for select to authenticated
  using (user_id = (select auth.uid()));
create policy notifications_update on public.notifications for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy notifications_delete on public.notifications for delete to authenticated
  using (user_id = (select auth.uid()));

-- Communication
create policy email_logs_select on public.email_logs for select to authenticated
  using (organization_id is not null and private.crm_allowed(organization_id, 'communication', 'communication.read', false));
create policy email_logs_insert on public.email_logs for insert to authenticated
  with check (organization_id is not null and sent_by = (select auth.uid())
              and private.crm_allowed(organization_id, 'communication', 'communication.send', true));

-- Integrations (secrets are never selectable by clients: column privileges)
create policy integration_configurations_all on public.integration_configurations for all to authenticated
  using (private.crm_allowed(organization_id, 'settings', 'integrations.manage', false))
  with check (private.crm_allowed(organization_id, 'settings', 'integrations.manage', true));
create policy meta_page_connections_all on public.meta_page_connections for all to authenticated
  using (private.crm_allowed(organization_id, 'marketing', 'integrations.manage', false))
  with check (private.crm_allowed(organization_id, 'marketing', 'integrations.manage', true));
create policy web_forms_all on public.web_forms for all to authenticated
  using (private.crm_allowed(organization_id, 'marketing', 'integrations.manage', false))
  with check (private.crm_allowed(organization_id, 'marketing', 'integrations.manage', true));

revoke select (secret_ciphertext) on public.integration_configurations from authenticated;
revoke select (access_token_ciphertext) on public.meta_page_connections from authenticated;
revoke select, update on public.integration_configurations from authenticated;
grant select (id, organization_id, provider, status, config, last_error, last_event_at, updated_by, created_at, updated_at)
  on public.integration_configurations to authenticated;
grant update (status, config, updated_by) on public.integration_configurations to authenticated;
revoke select, update on public.meta_page_connections from authenticated;
grant select (id, organization_id, page_id, page_name, form_ids, default_owner_id, campaign_id, is_active, created_by, created_at)
  on public.meta_page_connections to authenticated;
grant update (page_name, form_ids, default_owner_id, campaign_id, is_active) on public.meta_page_connections to authenticated;

-- Imports
create policy import_jobs_select on public.import_jobs for select to authenticated
  using (private.org_can_read(organization_id) and private.has_permission(organization_id, (entity || 's.import')::text));
create policy import_jobs_insert on public.import_jobs for insert to authenticated
  with check (private.org_can_write(organization_id) and private.has_permission(organization_id, (entity || 's.import')::text)
              and created_by = (select auth.uid()));
create policy import_jobs_update on public.import_jobs for update to authenticated
  using (private.org_can_write(organization_id) and private.has_permission(organization_id, (entity || 's.import')::text))
  with check (private.org_can_write(organization_id));
create policy import_rows_select on public.import_rows for select to authenticated
  using (exists (select 1 from public.import_jobs j where j.id = job_id));
create policy import_rows_insert on public.import_rows for insert to authenticated
  with check (exists (select 1 from public.import_jobs j where j.id = job_id and j.organization_id = organization_id));
create policy import_rows_update on public.import_rows for update to authenticated
  using (exists (select 1 from public.import_jobs j where j.id = job_id))
  with check (exists (select 1 from public.import_jobs j where j.id = job_id and j.organization_id = organization_id));

-- Automation
create policy automation_workflows_all on public.automation_workflows for all to authenticated
  using (private.crm_allowed(organization_id, 'automation', 'automation.manage', false))
  with check (private.crm_allowed(organization_id, 'automation', 'automation.manage', true));
create policy automation_executions_select on public.automation_executions for select to authenticated
  using (private.crm_allowed(organization_id, 'automation', 'automation.manage', false));

-- ---------------------------------------------------------------------------
-- Organization access tables
-- ---------------------------------------------------------------------------

create policy permissions_select on public.permissions for select to authenticated using (true);

create policy organization_roles_select on public.organization_roles for select to authenticated
  using (private.is_org_member(organization_id) or private.has_platform_permission('organizations.read'));
create policy organization_roles_delete on public.organization_roles for delete to authenticated
  using (not is_system and private.crm_allowed(organization_id, 'roles', 'roles.manage', true)
         and not exists (select 1 from public.organization_memberships m where m.role_id = id));

create policy role_permissions_select on public.role_permissions for select to authenticated
  using (private.is_org_member(organization_id) or private.has_platform_permission('organizations.read'));
create policy field_permissions_select on public.field_permissions for select to authenticated
  using (private.is_org_member(organization_id));

create policy organization_memberships_select on public.organization_memberships for select to authenticated
  using (user_id = (select auth.uid()) or private.is_org_member(organization_id)
         or private.has_platform_permission('organizations.read'));

create policy invitations_select on public.invitations for select to authenticated
  using ((kind = 'organization' and private.crm_allowed(organization_id, 'team', 'team.manage', false))
         or (kind = 'platform' and private.has_platform_permission('platform_users.manage'))
         or (kind = 'organization' and private.has_platform_permission('organizations.read')));
create policy invitations_update on public.invitations for update to authenticated
  using ((kind = 'organization' and private.crm_allowed(organization_id, 'team', 'team.manage', true))
         or (kind = 'platform' and private.has_platform_permission('platform_users.manage')))
  with check (status = 'revoked');

create policy profiles_select on public.profiles for select to authenticated
  using (id = (select auth.uid())
         or private.is_platform_user()
         or exists (
           select 1 from public.organization_memberships mine
           join public.organization_memberships theirs on theirs.organization_id = mine.organization_id
           where mine.user_id = (select auth.uid()) and mine.status = 'active' and theirs.user_id = profiles.id));
create policy profiles_update on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));
revoke update on public.profiles from authenticated;
grant update (full_name, phone, avatar_path, locale, timezone, theme) on public.profiles to authenticated;

-- ---------------------------------------------------------------------------
-- Platform tables
-- ---------------------------------------------------------------------------

create policy platform_roles_select on public.platform_roles for select to authenticated using (private.is_platform_user());
create policy platform_roles_write on public.platform_roles for all to authenticated
  using (private.has_platform_permission('platform_roles.manage') and not is_system)
  with check (private.has_platform_permission('platform_roles.manage') and not is_system);
create policy platform_permissions_select on public.platform_permissions for select to authenticated using (private.is_platform_user());
create policy platform_role_permissions_select on public.platform_role_permissions for select to authenticated using (private.is_platform_user());
create policy platform_role_permissions_write on public.platform_role_permissions for all to authenticated
  using (private.has_platform_permission('platform_roles.manage')
         and not exists (select 1 from public.platform_roles r where r.id = role_id and r.key = 'super_admin'))
  with check (private.has_platform_permission('platform_roles.manage')
              and permission_key <> 'platform.all'
              and not exists (select 1 from public.platform_roles r where r.id = role_id and r.key = 'super_admin'));

create policy platform_users_select on public.platform_users for select to authenticated
  using (user_id = (select auth.uid()) or private.is_platform_user());
create policy platform_users_update on public.platform_users for update to authenticated
  using (private.has_platform_permission('platform_users.manage') and user_id <> (select auth.uid()))
  with check (private.has_platform_permission('platform_users.manage')
              and (private.has_platform_permission('platform.all')
                   or not exists (select 1 from public.platform_roles r where r.id = role_id and r.key = 'super_admin')));

create policy modules_select on public.modules for select to authenticated using (true);
create policy modules_update on public.modules for update to authenticated
  using (private.has_platform_permission('modules.manage')) with check (private.has_platform_permission('modules.manage'));
create policy module_dependencies_select on public.module_dependencies for select to authenticated using (true);
create policy module_dependencies_write on public.module_dependencies for all to authenticated
  using (private.has_platform_permission('modules.manage')) with check (private.has_platform_permission('modules.manage'));

create policy packages_select on public.packages for select to authenticated using (private.is_platform_user());
create policy packages_write on public.packages for all to authenticated
  using (private.has_platform_permission('packages.manage')) with check (private.has_platform_permission('packages.manage'));
create policy package_versions_select on public.package_versions for select to authenticated using (private.is_platform_user());
create policy package_versions_write on public.package_versions for all to authenticated
  using (private.has_platform_permission('packages.manage')) with check (private.has_platform_permission('packages.manage'));
create policy package_version_modules_select on public.package_version_modules for select to authenticated using (private.is_platform_user());
create policy package_version_modules_write on public.package_version_modules for all to authenticated
  using (private.has_platform_permission('packages.manage')) with check (private.has_platform_permission('packages.manage'));

create policy organizations_select on public.organizations for select to authenticated
  using (private.has_platform_permission('organizations.read') or private.is_org_member(id));
create policy organizations_update on public.organizations for update to authenticated
  using (private.has_platform_permission('organizations.manage') or private.crm_allowed(id, 'settings', 'settings.manage', true))
  with check (private.has_platform_permission('organizations.manage') or private.crm_allowed(id, 'settings', 'settings.manage', true));
revoke update on public.organizations from authenticated;
grant update (name, industry, contact_name, contact_email, contact_phone, website, city, address, tax_registration_number,
              timezone, currency, default_locale, branding) on public.organizations to authenticated;

create policy organization_settings_select on public.organization_settings for select to authenticated
  using (private.is_org_member(organization_id) or private.has_platform_permission('organizations.read'));
create policy organization_settings_update on public.organization_settings for update to authenticated
  using (private.crm_allowed(organization_id, 'settings', 'settings.manage', true))
  with check (private.crm_allowed(organization_id, 'settings', 'settings.manage', true));

create policy subscriptions_select on public.subscriptions for select to authenticated
  using (private.has_platform_permission('subscriptions.read')
         or (private.is_org_member(organization_id) and private.has_permission(organization_id, 'settings.manage')));
create policy subscription_history_select on public.subscription_history for select to authenticated
  using (private.has_platform_permission('subscriptions.read')
         or (private.is_org_member(organization_id) and private.has_permission(organization_id, 'settings.manage')));

create policy organization_module_entitlements_select on public.organization_module_entitlements for select to authenticated
  using (private.has_platform_permission('modules.read') or private.is_org_member(organization_id));
create policy organization_module_activations_select on public.organization_module_activations for select to authenticated
  using (private.has_platform_permission('modules.read') or private.is_org_member(organization_id));
create policy module_activation_history_select on public.module_activation_history for select to authenticated
  using (private.has_platform_permission('modules.read')
         or (private.is_org_member(organization_id) and private.has_permission(organization_id, 'settings.manage')));

create policy feature_flags_select on public.feature_flags for select to authenticated using (true);
create policy feature_flags_write on public.feature_flags for all to authenticated
  using (private.has_platform_permission('settings.manage')) with check (private.has_platform_permission('settings.manage'));
create policy organization_feature_flags_select on public.organization_feature_flags for select to authenticated
  using (private.is_platform_user() or private.is_org_member(organization_id));
create policy organization_feature_flags_write on public.organization_feature_flags for all to authenticated
  using (private.has_platform_permission('settings.manage')) with check (private.has_platform_permission('settings.manage'));

create policy usage_records_select on public.usage_records for select to authenticated
  using (private.has_platform_permission('analytics.read'));

create policy platform_settings_select on public.platform_settings for select to authenticated using (private.is_platform_user());
create policy platform_settings_write on public.platform_settings for all to authenticated
  using (private.has_platform_permission('settings.manage')) with check (private.has_platform_permission('settings.manage'));

create policy billing_invoices_select on public.billing_invoices for select to authenticated
  using (private.has_platform_permission('billing.read')
         or (status <> 'draft' and private.is_org_member(organization_id) and private.has_permission(organization_id, 'settings.manage')));
create policy billing_invoice_items_select on public.billing_invoice_items for select to authenticated
  using (exists (select 1 from public.billing_invoices i where i.id = invoice_id));
create policy billing_payments_select on public.billing_payments for select to authenticated
  using (exists (select 1 from public.billing_invoices i where i.id = invoice_id));
create policy billing_credit_adjustments_select on public.billing_credit_adjustments for select to authenticated
  using (exists (select 1 from public.billing_invoices i where i.id = invoice_id));

create policy support_tickets_select on public.support_tickets for select to authenticated
  using (private.has_platform_permission('support.read')
         or (organization_id is not null and private.is_org_member(organization_id)
             and (created_by = (select auth.uid()) or private.has_permission(organization_id, 'settings.manage'))));
create policy support_tickets_update on public.support_tickets for update to authenticated
  using (private.has_platform_permission('support.manage')) with check (private.has_platform_permission('support.manage'));

create policy support_messages_select on public.support_messages for select to authenticated
  using (private.has_platform_permission('support.read')
         or (not is_internal and exists (select 1 from public.support_tickets t where t.id = ticket_id)));
create policy support_messages_insert on public.support_messages for insert to authenticated
  with check (author_id = (select auth.uid()) and (
    private.has_platform_permission('support.manage')
    or (not is_internal and exists (select 1 from public.support_tickets t where t.id = ticket_id and t.status <> 'closed'))));

create policy support_access_grants_select on public.support_access_grants for select to authenticated
  using (private.has_platform_permission('support.read')
         or private.crm_allowed(organization_id, 'settings', 'settings.manage', false));

create policy platform_announcements_select on public.platform_announcements for select to authenticated
  using (private.has_platform_permission('announcements.manage')
         or (is_published and starts_at <= now() and (ends_at is null or ends_at > now())
             and (audience = 'global' or private.is_org_member(organization_id))));
create policy platform_announcements_write on public.platform_announcements for all to authenticated
  using (private.has_platform_permission('announcements.manage'))
  with check (private.has_platform_permission('announcements.manage'));

create policy notification_templates_select on public.notification_templates for select to authenticated using (private.is_platform_user());
create policy notification_templates_write on public.notification_templates for all to authenticated
  using (private.has_platform_permission('settings.manage')) with check (private.has_platform_permission('settings.manage'));

create policy audit_logs_select on public.audit_logs for select to authenticated
  using (private.has_platform_permission('audit.read')
         or (scope = 'organization' and organization_id is not null
             and private.crm_allowed(organization_id, 'settings', 'audit.read', false)));

create policy background_jobs_select on public.background_jobs for select to authenticated
  using (private.has_platform_permission('integrations.read'));
create policy webhook_events_select on public.webhook_events for select to authenticated
  using (private.has_platform_permission('integrations.read')
         or (organization_id is not null and private.crm_allowed(organization_id, 'settings', 'integrations.manage', false)));

-- rate_limits and document_sequences intentionally have no policies.

-- Function execution hardening: private helpers are not callable by clients
revoke all on all functions in schema private from public, anon;
grant execute on all functions in schema private to authenticated, service_role;
