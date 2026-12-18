# 07 — Roles and Permissions

Security is enforced in PostgreSQL. RLS policies and SECURITY DEFINER functions call `private.crm_can(org, permission, scope)` and related helpers. The TypeScript helpers in `src/lib/permissions.ts` mirror those rules only to hide buttons and navigation.

## Customer organization roles

Every new organization gets three system roles (`private.seed_default_roles`):

| Key | Name | Default access |
| --- | --- | --- |
| `org_admin` | Organization Administrator | Superuser for the workspace (rank 100). Cannot be deleted. The last active administrator cannot be removed or demoted. |
| `manager` | Manager | Team-scope records, quotation approval, reports (rank 50) |
| `standard_user` | Standard User | Own records (rank 10) |

Administrators can create custom roles under **Roles & Permissions**. Saving goes through the `save_role` RPC, which enforces **delegation**:
- The caller can only create or edit roles ranked below their own.
- The caller can only grant permissions they hold, at a scope no wider than their own.

## Permission catalogue (61 keys)

Each key is `module.action` with a scope of `own`, `team`, or `all`:

- **Leads:** `leads.read/create/update/delete/assign/convert/import/export`
- **Contacts / Companies / Products:** `read/create/update/delete/import/export`
- **Deals:** `read/create/update/delete/export`
- **Quotations:** `quotations.read/create/update/delete/approve/send/manage`
- **Activities:** `activities.read/create/update/delete`
- **Other:** `calendar.read`, `communication.read/send/manage`, `marketing.read/manage`, `automation.manage`, `customization.manage`, `pipelines.manage`, `reports.read/export`, `team.read/manage`, `roles.read/manage`, `settings.manage`, `integrations.manage`, `audit.read`, `dashboard.read`

Scope meaning:
- `own` — records where `owner_id` is the user.
- `team` — records owned by members of the same team.
- `all` — every record in the organization.

## Field-level rules

`field_permissions` lets a role hide a field or make it read-only (for example `lead.estimated_value`, `deal.value`, `product.cost_price`).

These rules are enforced in the **application layer**:
- `redactFields` removes hidden values before data is sent to the browser.
- `stripReadOnlyFields` drops read-only values from updates.

PostgreSQL RLS works at row level, not column level. A user with database credentials and API access could therefore read hidden columns of rows they are allowed to see. This trade-off is recorded in [21-ARCHITECTURAL-DECISIONS.md](21-ARCHITECTURAL-DECISIONS.md).

## Access level and module gating

`private.org_access_level(org)` returns:
- `none` — organization not active, or membership not active.
- `read` — subscription expired.
- `write` — trialing, active, or grace (within dates).

Every write policy requires `write`. Every CRM policy also requires `private.module_enabled(org, module)`.

## Platform roles

| Role | Permissions |
| --- | --- |
| `super_admin` | `platform.all` |
| `platform_admin` | everything except `organizations.delete` and `platform_roles.manage` |
| `customer_success` | organizations, modules, support, announcements, read billing and analytics |
| `subscription_manager` | subscriptions, packages, modules, read billing |
| `finance_admin` | billing, read subscriptions and analytics |
| `support_engineer` | support desk, integrations, request customer-data access |
| `auditor` | read-only across the platform including the audit log |

Rules for platform staff:
- `mfa_required` (on by default) means a staff member has no platform permissions until their session is at AAL2 (TOTP verified).
- Platform roles are seeded in migrations and shown read-only in the portal.

## Support access to customer data

Platform staff never see customer CRM data by default. The steps are:

1. A staff member with `support.access_customer_data` requests access with a reason, modules, and a duration of up to 72 hours (`request_support_access`).
2. An organization administrator approves or denies under Settings → Support access.
3. While the grant is approved and not expired, `private.has_support_access(org, module)` gives **read** access to those modules only.
4. Every step is audited. Grants can be revoked at any time. `run_maintenance()` expires them.
