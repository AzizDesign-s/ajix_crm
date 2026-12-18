# 03 — Information Architecture

## Public and authentication routes (`src/app/[locale]/(auth)`)

`/login`, `/forgot-password`, `/reset-password`, `/accept-invite?token=…`, `/mfa`, `/verify-email`, `/unauthorized`, `/suspended`, `/session-expired`, `/status`.

`/{locale}` redirects as follows:
- Platform staff go to `/admin`.
- Organization members go to `/app`.
- Everyone else goes to `/login`.

## Customer workspace (`src/app/[locale]/(workspace)/app`)

| Section | Routes |
| --- | --- |
| Dashboard | `/app` |
| Leads | `/app/leads`, `/new`, `/[id]`, `/[id]/edit`, `/board`, `/import`, `/duplicates` |
| Contacts | `/app/contacts`, `/new`, `/[id]`, `/[id]/edit`, `/import` |
| Companies | `/app/companies`, `/new`, `/[id]`, `/[id]/edit`, `/import` |
| Deals | `/app/deals`, `/new`, `/[id]`, `/[id]/edit`, `/board` (pipeline) |
| Products | `/app/products`, `/new`, `/[id]`, `/import` |
| Quotations | `/app/quotations`, `/new`, `/[id]`, `/[id]/edit` |
| Activities / Calendar | `/app/activities`, `/app/calendar` |
| Communication | `/app/communication` (send email, templates, log) |
| Marketing | `/app/marketing?tab=forms\|meta\|campaigns\|imports\|webhooks` |
| Automation | `/app/automation`, `/new`, `/[id]`, `?tab=executions` |
| Reports | `/app/reports` |
| Team / Roles | `/app/team`, `/app/roles`, `/app/roles/[id]` |
| Settings | `/app/settings/{general,modules,pipelines,leads,custom-fields,subscription,support-access,audit,data}` |
| Other | `/app/notifications`, `/app/profile`, `/app/support`, `/app/unavailable?module=` |

Navigation is defined in `src/config/navigation.ts`. Each item declares the module and permission it needs. Items the user cannot use are hidden. Opening such a URL directly redirects to `/unauthorized`, or to `/app/unavailable` when the module is not active.

## Super Admin portal (`src/app/[locale]/(platform)/admin`)

`/admin` (dashboard), `/organizations`, `/organizations/new`, `/organizations/[id]?tab=overview|subscription|modules|billing|audit`, `/subscriptions`, `/packages`, `/packages/[id]`, `/modules`, `/billing`, `/billing/new`, `/billing/[id]`, `/users`, `/roles`, `/support` (`?ticket=`, `?tab=access`), `/analytics`, `/integrations` (`?tab=jobs`), `/announcements`, `/audit`, `/settings`, `/profile`, `/notifications`.

## Global UI

- Top bar: organization switcher, command palette (⌘K / Ctrl+K, with `g l`-style shortcuts), quick-create menu, notification centre, theme switcher, language switcher, and user menu.
- A subscription banner shows trial, grace, and read-only states.
- An offline indicator appears when the network drops.
