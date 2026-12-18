# 08 — Subscriptions and Modules

## Packages and versions

- A **package** (for example Starter, Professional, Enterprise, Custom) is a named product.
- A package has numbered **versions**. Each version holds:
  - currency, monthly and annual price
  - user limit, storage limit (MB), trial days
  - each module's inclusion: `included`, `optional`, or not included
- A version is a draft until published.
- **Published versions are immutable.** A database trigger rejects changes. Existing subscriptions therefore keep the exact terms they were sold on. To change terms, create a new version.
- Seeded packages carry the label "DEV SAMPLE" pricing. Set real prices before selling.

## Subscriptions

One current subscription per organization.

| Status | Effect |
| --- | --- |
| `trialing` | Full write access until `trial_ends_at` |
| `active` | Full write access until `current_period_end` |
| `grace` | Full write access until `grace_ends_at`, with a banner |
| `expired` | **Read-only**: data visible, writes blocked by RLS |
| `suspended` | No workspace access |
| `cancelled` | No workspace access |

### Super Admin actions

Organization → Subscription tab, calling the `change_subscription(org, action, payload)` RPC:

| Action | What it does |
| --- | --- |
| `new_subscription` | Starts a trial on a package version |
| `start_trial` | Restarts or extends a trial by N days |
| `activate` | N months, billing cycle, optional price override |
| `renew` | Extends the paid period by N months |
| `change_package` | Moves to another version `now` or at `period_end` (stored as `scheduled_change`) |
| `cancel_scheduled_change` | Removes a scheduled package change |
| `update_limits` | User limit, storage limit, grace days |
| `suspend` / `reactivate` / `expire` / `cancel` | Lifecycle transitions (cancel needs a reason) |

Every change writes `subscription_history` and the audit log.

`run_maintenance()` runs from the cron route and handles time-based work:
- applying scheduled package changes that are due
- trials and periods that ended → grace (or expired when there is no grace period)
- grace end → expired
- renewal reminders 7 days ahead
- quotation validity expiry
- expiring support grants and invitations
- marking invoices overdue
- overdue-task notifications

### Upgrades and downgrades never delete data

- Losing a module entitlement hides the module (RLS and UI). Its records stay in the database and come back when the module is re-enabled.
- Lowering the user limit does not deactivate anyone. New invitations and activations are blocked while seats are over the limit.
- Storage over the limit blocks new uploads only (storage trigger).

## Modules

There are 18 modules. Four are system modules (always on). The other 14 need:

1. **Entitlement:**
   - included in the package version, or
   - an `optional` module chosen at provisioning, or
   - a Super Admin override (`grant` / `revoke`).

   Dependencies are respected: Deals→Contacts, Pipeline→Deals, Quotations→Products and Contacts, Calendar→Activities, Marketing→Leads, Automation→Leads.
2. **Activation:** an organization administrator switches the module on under Settings → Modules (`set_module_activation`). Activation fails if a dependency is not active.

`private.module_enabled(org, key)` combines both conditions. It is used in every CRM RLS policy, in the navigation, and in `requireModule` / `requirePermission`. When a module is off, the user sees `/app/unavailable`.

## Seats

Activating a membership or accepting an invitation checks `subscriptions.user_limit`. A database trigger enforces this.
