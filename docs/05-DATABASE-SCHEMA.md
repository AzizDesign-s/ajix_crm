# 05 — Database Schema

The schema is defined only by the SQL files in `supabase/migrations` (applied in filename order). This page is a map. The SQL is the source of truth.

## Conventions

- Primary keys are `uuid` (`gen_random_uuid()`). Timestamps are `timestamptz`.
- Tenant tables carry `organization_id` and `UNIQUE (organization_id, id)`. Child tables reference parents with **composite foreign keys** `(organization_id, parent_id)`, so a record can never point at another tenant's data.
- Money is `numeric(14,2)`. Rates are `numeric(5,2)`.
- `updated_at` is maintained by trigger. Sensitive tables have audit triggers that write to `audit_logs`, which is append-only (UPDATE and DELETE are rejected by a trigger).
- Helper functions live in the `private` schema, which is not exposed through the API. They are `SECURITY DEFINER` with `search_path = ''`.
- Document numbers (`QT-2026-00001`, `AJX-INV-2026-00001`, `SUP-2026-00001`) come from `private.next_document_number()` using row-locked counters, so they never collide.

## Tables (84)

Policies = number of RLS policies on the table. RLS is enabled on every table. Tables without policies (e.g. `rate_limits`, `document_counters`) are reachable only through definer functions or the service role.

| Table | Columns | Kind | Policies |
| --- | --- | --- | --- |
| `activities` | 31 | tenant | 4 |
| `attachments` | 15 | tenant | 3 |
| `audit_logs` | 14 | tenant | 1 |
| `automation_executions` | 14 | tenant | 1 |
| `automation_workflows` | 14 | tenant | 1 |
| `background_jobs` | 15 | tenant | 1 |
| `billing_credit_adjustments` | 7 | tenant | 1 |
| `billing_invoice_items` | 11 | platform/global | 1 |
| `billing_invoices` | 22 | tenant | 1 |
| `billing_payments` | 10 | tenant | 1 |
| `campaigns` | 15 | tenant | 4 |
| `companies` | 21 | tenant | 4 |
| `contacts` | 26 | tenant | 4 |
| `custom_field_definitions` | 13 | tenant | 4 |
| `deal_products` | 11 | tenant | 2 |
| `deal_stage_history` | 10 | tenant | 1 |
| `deals` | 26 | tenant | 4 |
| `departments` | 4 | tenant | 4 |
| `document_sequences` | 4 | platform/global | 0 |
| `duplicate_candidates` | 12 | tenant | 1 |
| `email_logs` | 16 | tenant | 2 |
| `email_templates` | 10 | tenant | 4 |
| `favorites` | 5 | tenant | 1 |
| `feature_flags` | 5 | platform/global | 2 |
| `field_permissions` | 5 | tenant | 1 |
| `import_jobs` | 17 | tenant | 3 |
| `import_rows` | 8 | tenant | 3 |
| `integration_configurations` | 11 | tenant | 1 |
| `invitations` | 15 | tenant | 2 |
| `lead_conversions` | 8 | tenant | 1 |
| `lead_sources` | 9 | tenant | 4 |
| `lead_statuses` | 12 | tenant | 4 |
| `leads` | 40 | tenant | 4 |
| `meta_page_connections` | 11 | tenant | 1 |
| `module_activation_history` | 6 | tenant | 1 |
| `module_dependencies` | 2 | platform/global | 2 |
| `modules` | 9 | platform/global | 2 |
| `notes` | 13 | tenant | 4 |
| `notification_preferences` | 5 | tenant | 1 |
| `notification_templates` | 7 | platform/global | 2 |
| `notifications` | 10 | tenant | 3 |
| `organization_feature_flags` | 3 | tenant | 2 |
| `organization_memberships` | 13 | tenant | 1 |
| `organization_module_activations` | 5 | tenant | 1 |
| `organization_module_entitlements` | 7 | tenant | 1 |
| `organization_roles` | 11 | tenant | 2 |
| `organization_settings` | 12 | tenant | 2 |
| `organizations` | 27 | platform/global | 2 |
| `package_version_modules` | 3 | platform/global | 2 |
| `package_versions` | 15 | platform/global | 2 |
| `packages` | 10 | platform/global | 2 |
| `permissions` | 6 | platform/global | 1 |
| `pipeline_stages` | 11 | tenant | 4 |
| `pipelines` | 9 | tenant | 4 |
| `platform_announcements` | 11 | tenant | 2 |
| `platform_permissions` | 3 | platform/global | 1 |
| `platform_role_permissions` | 2 | platform/global | 2 |
| `platform_roles` | 7 | platform/global | 2 |
| `platform_settings` | 4 | platform/global | 2 |
| `platform_users` | 9 | platform/global | 2 |
| `product_categories` | 4 | tenant | 4 |
| `products` | 21 | tenant | 4 |
| `profiles` | 10 | platform/global | 2 |
| `quotation_approvals` | 10 | tenant | 1 |
| `quotation_items` | 18 | tenant | 1 |
| `quotation_responses` | 9 | tenant | 1 |
| `quotation_templates` | 9 | tenant | 4 |
| `quotation_versions` | 22 | tenant | 1 |
| `quotations` | 21 | tenant | 3 |
| `rate_limits` | 3 | platform/global | 0 |
| `recently_viewed` | 6 | tenant | 1 |
| `record_tags` | 5 | tenant | 2 |
| `role_permissions` | 4 | tenant | 1 |
| `saved_views` | 11 | tenant | 2 |
| `subscription_history` | 9 | tenant | 1 |
| `subscriptions` | 23 | tenant | 1 |
| `support_access_grants` | 14 | tenant | 1 |
| `support_messages` | 6 | platform/global | 2 |
| `support_tickets` | 13 | tenant | 2 |
| `tags` | 5 | tenant | 4 |
| `teams` | 8 | tenant | 4 |
| `usage_records` | 5 | tenant | 1 |
| `web_forms` | 12 | tenant | 1 |
| `webhook_events` | 11 | tenant | 1 |

## Key relationships

- `organizations` 1—n `organization_memberships` n—1 `organization_roles` n—n `organization_role_permissions`.
- `organizations` 1—n `subscriptions` n—1 `package_versions` n—1 `packages`, plus `package_version_modules`.
- Module access is computed in `private.module_enabled(org, key)`:
  - `module_entitled` must be true — from the package version, `organization_module_entitlements` overrides, and module dependencies.
  - `organization_module_activations.is_active` must be true.
- `leads` → (conversion) `contacts`, `companies`, `deals`. `lead_conversions` records the result idempotently.
- `deals` n—1 `pipelines`/`pipeline_stages`. `deal_stage_history` stores every move.
- `quotations` 1—n `quotation_versions` 1—n `quotation_items`. Approvals are stored in `quotation_approvals`.
- `billing_invoices` 1—n `billing_invoice_items`, `billing_payments`, `billing_credit_adjustments`.
- `support_tickets` 1—n `support_messages` (internal notes visible to staff only). `support_access_grants` controls staff access to customer data.

## Public RPC functions

These are callable by signed-in users unless noted. Every one re-checks permissions internally.

`accept_invitation, add_invoice_credit, change_subscription, convert_lead, create_org_invitation, create_platform_invitation, create_quotation, create_quotation_revision, create_support_ticket, crm_dashboard, crm_report, decide_quotation, decide_support_access, duplicate_quotation, get_invitation, get_workspace_context, global_search, log_data_export, mark_quotation_sent, move_deal_stage, my_access_summary, platform_analytics, platform_dashboard, provision_organization, purge_organization, reassign_records, record_invoice_payment, record_quotation_response, record_timeline, reopen_deal, request_support_access, resolve_duplicate, retry_job, revoke_support_access, save_field_permissions, save_invoice, save_quotation_draft, save_role, set_invoice_status, set_module_activation, set_module_entitlement, set_organization_status, submit_quotation, update_membership`

**Service role only:** `capture_web_form_lead, web_form_origins, register_meta_lead_event, complete_meta_lead_event, claim_jobs, complete_job, enqueue_job, process_automation, run_maintenance, hit_rate_limit`.

## Storage

Both buckets are private:
- `crm-files` — attachments, path `{organization_id}/…`
- `org-branding` — logos

Storage policies check organization membership and module permissions. A trigger enforces the subscription's storage limit. Files are served only through short-lived signed URLs.

## Development seed

`supabase/seed.sql` contains fictional data only. It refuses to run unless the session sets `ajix.allow_dev_seed = on`, which `npm run db:seed` does after its production checks.
