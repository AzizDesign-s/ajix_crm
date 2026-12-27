# AJIX CRM — Organization Admin & Employee Workspace
## Repository audit and proposed implementation roadmap, V1.0
**Prepared for Aji / AJIX Technologies | 22 December 2026 | Decision: approval required**

Baseline: [GitHub main, 3e1e272](https://github.com/AzizDesign-s/ajix_crm/commit/3e1e272123e452c75821dc69bcd9ad422677fe28). Tree review: 889 entries, not truncated. Source paths, migrations and test files inspected across all domains. No repository modification, migration, provider calls or live customer changes made. This is a source audit, not new runtime verification. [CI run](https://github.com/AzizDesign-s/ajix_crm/actions/runs/50794037787) confirmed green: install, translations, typecheck, lint, formatting, unit, PostgreSQL security integration with Supabase stub, build, public desktop/mobile smoke. Credential-gated signed-in cases are not established by the green result; do not treat this report as production certification.

## 1. Executive decision and remaining platform dependencies
Retain one Next.js app, one centralized Auth, /en/app and /ar/app for all customer roles, /admin for platform staff. Retain the 18-module registry; the 30 requested capability areas are product groupings, not 30 new entitlements. The approved Super Admin design is the presentation reference, not a permission inheritance mechanism.

| Priority | Actual finding | Decision |
|---|---|---|
| P0 | 00200_platform.sql stores immutable published version, scalar seats and storage; 00300 seat limit counts active memberships, not pending invites, without a shared serialization lock | Add per-license pools, preserve existing terms, enforce reserved + active capacity atomically |
| P0 | Field restrictions explicitly application-only (docs/07 and ADR-05); row RLS cannot stop access to permitted rows' sensitive columns; role field writes are separate RPCs | Inventory API grants; enforce field-safe read projections and mutation checks for all roles; atomic delegable role writes |
| P0 | Existing customer admin last-admin check not proven under simultaneous reciprocal removals; 09950 platform guard is not customer guard | Add concurrent two-session tests and transaction-scoped organization lock; protect owner and last active eligible admin separately |
| P0 | features/shell/actions.ts sets workspace cookie after membership check, but unavailable subscription may fall back | Explicit unavailable state and safe switch validation; partition cache and transient client state by tenant |
| P1 | Initial org provisioning and owner invite exist; owner transfer and end-to-end departure preview incomplete | Keep provisioning; add explicit MFA/authorized transfer and atomic reassign/deactivate/release, per-org |
| P1 | Two table implementations: workspace RecordTable has typed records and bulk actions; platform OptimusTable supports reorder, visibility, pin and sync | Share toolbar, pagination, filter, menu and column-state primitives; do not drop bulk features |
| P1 | Customer-facing billing is not the same as platform invoice administration | Expose safe customer read models, billing requests only; no customer ability to mark payment confirmed |
| P1 | Platform Help article workflow internal; no customer-facing help route found | Publish separately approved customer-safe articles; do not expose internal staff articles |
| P1 | Quotes email provider call precedes mark-sent write in features/quotations/actions.ts | Add durable send intent, provider idempotency, reconciliation; verify in isolated sandbox |
| Release | Hosted worker/migrations/email/Meta/storage/restore unverified in this audit | Staging then production only with explicit authorization; no production costs yet |

## 2. Baseline by domain (deliverables 1, 2, 5–7, 14–17)
The companion Feature Matrix enumerates requirement-level rows with the requested 25 fields. Statuses are deliberately conservative: implemented-improve means source exists but current exact end-to-end test not proven; partially implemented means some surface exists; unable to verify means individual item needs further evidence. Not implemented is reserved for clear missing architecture; deferred indicates a proposed later feature. No percentage of product completion inferred from page count.

Paths abbreviated below: app/ = src/app/[locale]/(workspace)/app/ ; features/ = src/features/ ; numbered SQL = supabase/migrations/20260101NNNNN_*.sql. Exact migration names can be resolved in repository tree.

| Area | Existing evidence | Keep / enhance |
|---|---|---|
| Auth | features/auth/actions.ts; lib/auth/session.ts; lib/auth/workspace.ts; features/shell/actions.ts | retain password, MFA/setup, invitation and active membership routing; verify all unavailable states, safe default and portal selector |
| Roles | 00300_org_access.sql; 00600_platform_ops.sql; 00700 RLS; features/roles/actions.ts | three protected role presets; custom role rank/own-team-all; add business templates, field enforcement and effective preview |
| Org administration | app/team/page.tsx; app/settings/[[...section]]/page.tsx; features/team/actions.ts | existing company configuration, invite, team and department creation, manual reassignment; expand directory, profile, hierarchy, branch model |
| CRM | 00400_crm.sql; 00500_crm_workflows.sql; app/leads, contacts, companies, deals, products, quotations | existing list/detail/actions, lead board, deal board, conversion/duplicates, product and quote workflows; improve UI and scope, do not rebuild |
| Import/export | features/imports/actions.ts; src/app/api/export/[entity]/route.ts | mapping/preview/partial retries; export current scopes; verify API caps and filter parity, audit RPC success, quote export, no hidden fields |
| Quote | features/quotations/actions.ts; 00500; tests/integration/db-security.test.ts | keep approval/customer status separate; no self approval, immutable versions, decimal totals; provider retry, Arabic PDF and approval inbox |
| Productivity | app/activities/page.tsx; app/calendar/page.tsx; app/communication/page.tsx | activities already task-like and calendar shares data; add My Day/Tasks views over same data; recurrence collaboration after validated MVP |
| Marketing | app/marketing/page.tsx; features/marketing/actions.ts; src/app/api/webhooks/meta/route.ts | forms, encrypted Meta tokens, webhook and campaign records; do not claim live provider acceptance |
| Automation | app/automation/page.tsx; features/automation/actions.ts; lib/jobs/runner.ts | workflow execution list and worker; add bounded conditions, preview and idempotency; outbound disabled in tests |
| Intelligence | app/page.tsx; app/reports/page.tsx; features/reports/components.tsx | crm_dashboard and crm_report, date filters saved views and CSV; add true widget layouts, targets, sharing/schedules |
| Notifications & support | app/notifications/page.tsx; app/support/page.tsx; features/support/actions.ts; 09310/09311 | persisted notices; ticket thread and temporary scoped grants; add customer KB and preference parity; preserve staff-only notes |
| Preferences/UI | app/profile/page.tsx; src/components/layouts/app-shell.tsx; src/components/layouts/command-palette.tsx; src/styles/globals.css; src/styles/appearance-preferences.css | reuse; no duplicate role-specific shell |
| Billing | 00200_platform.sql; 00600_platform_ops.sql; 09740 usage; 10020 usage history; 09900 reconciliation | real usage is active member count/storage, not allocated licenses. Separate commercial counts and actual usage |

## 3. IA and role experiences (deliverables 3,4,8)
Navigation is data-driven: module active AND entitlement AND license ceiling AND permission. Hide empty groups. Keep settings subnavigation, tabs and contextual routes; do not render all 30 entries in sidebar.
- Overview: Dashboard, My Day / My Workspace, Approvals, Recent activity (views of existing activities/quotes).
- Sales: Leads, Contacts, Companies, Deals, Pipeline (one deals data source).
- Commercial: Products & Services, Quotations; Price Lists in catalog settings.
- Productivity: Tasks, Activities, Calendar, Communication; Notes/Documents contextual record tabs, optional authorized index.
- Marketing: Campaigns, Lead Capture with Forms, Meta, Sources tabs.
- Intelligence: Reports & Analytics, Targets / Forecast (later).
- Automation: Workflows, Assignment Rules, Templates, History in one module.
- Administration: Employees, Teams, Departments, Branches, Roles & Permissions.
- Settings: Organization/Profile, Business, CRM, Customization, Integration, Import/Export, Security, Audit, Support Access.
- Subscription: Plan, Licenses, Modules, Usage, Billing and Payments as tabs; no operational navigation for Billing-only.
- Help & Support: Tickets, Guides, Updates.
Employee: Overview (My Day first); Sales/Commercial only relevant authorized records; Productivity; Approvals if eligible; Personal Reports/Performance where authorized; Help/Profile. Lite sees assigned work, calendar, notifications, profile, conditional attachments/comment/status only. Billing-only sees subscription, invoices, payment history and billing help; no operational data. Dual platform/customer member sees an authorized portal switcher; never shares platform permissions with tenant.

### Dashboard defaults and action scope
| Template | Dashboard default | Default access direction |
|---|---|---|
| Owner | Executive KPI, targets, pipeline forecast, security and commercial overview | owner designation + eligible Full admin, controlled transfer |
| Org administrator | Invitations, seat utilization, unassigned records, activity, audit | all tenant admin; no platform access |
| General manager | business metrics, department/team workload, pipeline | all authorized operational; no subscription/security default |
| Sales manager | team pipeline, leads, conversion, followups, approval queue | team CRM; approvals only expressly granted |
| Sales executive | own funnel, deals, quotes, today/tasks | own CRM create/mutate, quote submit; no approve by default |
| Marketing manager | spend/source conversion, lead quality, campaigns | campaign/integration scoped; no blanket finance/admin |
| Marketing executive | assigned campaign and lead quality/tasks | own/assigned marketing |
| Finance manager | approved quote values, revenue/discount checks | authorized quote/product/report financial fields, no subscription default |
| Operations manager | workload, task due, customer follow-up | team activities and allowed record summaries |
| Customer support agent | assigned interactions/tasks | tenant interaction data, not platform support internals |
| Standard employee | My Day, assigned work | own CRM preset where applicable |
| Lite employee | task queue, deadlines, calendar | explicitly assigned summaries and constrained updates |
| Auditor | approved read-only reports/audit | authorized reads only; export explicit opt-in |
| Billing administrator | renewal, invoices, outstanding balance, seats | restricted billing entitlement, no CRM |
The companion permission matrix is a proposed baseline, not a migration or automatic grants. Existing rank 100/50/10 and one primary role per membership retained. Owner is designation, commercial class separate. Manager/team scope does not follow org-chart reporting lines automatically. Branch/department scope only after RLS implementation. No automatic access to hidden material via dashboards, links, mentions or saved views.

## 4. Auth, authorization and licensing (deliverables 9–11,16)
Login: Supabase Auth -> signed identity/verified email requirement -> account/MFA checks -> platform and organization membership resolution -> authorized portal/workspace selector when needed -> validate current org status -> subscription access level -> valid allocated license -> module entitlement + activation -> permission scope + field rules -> load tenant-keyed preferences -> default route. Unauthorized, deactivated, revoked, expired invite or org/subscription state must explain next authorized step. Preserve existing URL architecture, invitation tokens and MFA. Expired currently read-only; suspended/cancelled no tenant CRM. Decide separately whether restricted billing access remains for renewal; no accidental CRM bypass.

Access algorithm: authenticated + active membership + org status + subscription write/read + valid license/action ceiling + module enabled + role action + record scope + field access + domain workflow. Server/RPC/RLS is authoritative. Never infer grant from frontend visibility. Use safe projections/allowlisted RPC or views, revoke broad underlying grants as needed, enforce mutations of hidden/read-only fields before SQL, review direct REST, RPC, joins, aggregate metrics, search, export, PDF, cache, storage signatures. Verify direct PostgREST on hosted disposable project, not just stub. Audit field rule changes; ensure only delegable permissions and equal-or-narrower field scopes, atomic role save. Last eligible admin concurrency lock and owner uniqueness. Revocation per org: membership access immediately refused; provider global signout only when authorized/appropriate because account may belong to unrelated orgs. Temp support approval separate, time + module + ticket bounded, auditable.

### Proposed license model (names illustrative; schema design requires approval)
- license_types: full, lite, billing_only; centrally allowlisted action/field ceiling. System roles do not escape it; billing-only cannot be an operational admin.
- package_version_license_prices: package_version, type, billing interval, currency, unit amount decimal, eligibility, trial/price terms. Immutable after publish; do not overwrite Starter contracts or rename existing families.
- subscription_license_pools: org/subscription, type, contracted quantity, effective dates, snapshot unit terms; grandfather legacy scalar limits with explicit migration mapping. Preserve null/unlimited semantics until decision. Existing active members backfill Full based on audited mapping; pending invitations grandfather safely, not silently overallocate.
- membership_license_assignments: tenant membership FK, type/pool, status, started/ended; unique active assignment per membership; billing-only max one complimentary slot, never counts against Full/Lite.
- invitation_license_reservations: invitation FK, pool, expires/released/accepted; reserve upon invite, atomically consume on accept; release on revoke/expiry, membership disable releases usable allocation not paid quantity.
- license_change_requests & history: requested/approved/rejected/applied, effective date, old/new qty, quote/proration snapshot, reason, actor, audit, idempotency key. AJIX staff confirm payment and agreement; customer may request only.
- Atomic transaction lock per organization across reservations, accepts, activation/reassignment, changes and admin invariant; index org/status/type, constraints, explicit over-capacity transition. Concurrent last slot only one succeeds. Downgrade preview lists impacts; no data deletion, no forced deactivation, scheduled at renewal by default. Warn existing over-capacity and block new use; policy decision before enforcing expired classes.
- Existing platform invoice/payment reconciliation remains separate. Decimal-safe proration with exact period convention/timezone, credit/tax/rounding contract, preview and approved immutable invoice. No price hardcode or auto charge. Storage quota remains private bucket policy, not reserved capacity.
- Proposed price inputs: Standard AED 29 monthly / 288 annual, Professional 59/588, Enterprise 99/948, Custom negotiated, Lite 15 monthly, one free restricted billing account, 14-day trial. Not current terms, not approved price migration. Decide whether annual Lite and taxes/proration; retain existing Starter nomenclature unless separately approved.

### Migration rollout
Inventory actual contracts and test fixture mapping -> additive schema with constraints -> transactional dual-read compatible legacy fallback -> dry-run backfill report incl unmatched/reservation/license conflicts -> feature flag disabled -> regression and rollback before enabling -> pilot disposable/staging -> explicit hosted approval. Preserve historical pricing/audit, no destructive migration. Generate/validate schema types or typed RPC boundaries. Roll back application/flag safely without removing data. Test both old and new versions on representative fixtures.

## 5. Workflows (deliverables 12–14,19)
Provision: platform selects published version -> explicit seat quantities, module eligibility and storage -> review initial subscription and invite email/link (link-only supported) -> track readiness and handover. Current platform workflow retained; extend license type reservations, no auto activation of optional module and no outbound test email.
Owner first login: accept/sign in, verify email/MFA, pick tenant, resumable checklist for profile/logo/currency/timezone/language/industry, modules & dependencies, sales pipeline/sources, teams/roles, invitations, import/integrations, dashboard. Required security/provisioning gates cannot skip; optional enrichment can. Store tenant-scoped checklist with timestamps, skip/undo/resume, no fictional completed steps.
Employee: accept pending valid reservation, existing/new account, verify identity, consume reservation atomically, complete personal profile/MFA, authorized workspace/role display, optional product tour, My Day. Invalid invite fails without leaking membership. Offboarding: preview owned leads/contacts/company/deal/quotes/activities, pending approvals, attachments/audit/history; choose eligible replacement (or approved retain historical owner), transactionally reassign supported open items, approve consequences + MFA where appropriate, membership inactive and usable seat release, audit, prevent access immediately, do not revoke unrelated tenant. Preserve immutable history. Owner transfer: verified eligible successor + explicit approval, lock org, prevent last admin loss, audit and notify appropriately.
Sales: create/intake leads -> duplicate review (never silent merge) -> assign+qualify -> convert contact mandatory, company/deal optional and idempotent -> authorized deal stage validation -> products/quote draft -> another eligible approver/changes/revision -> PDF/safe send intent -> customer accepted/declined/expired distinct from approval -> lost reason or won, reopen via explicit workflow -> activity follow-up. Each transition permission, subscription/license, transaction idempotency, success/failure/rollback/audit. Import mapping and partial retry, export selected/filter/page scoped with field checks.
Operations: task/calendar share activities, per-org Dubai date boundaries, notes and attachments permission; notifications after committed success. Marketing forms/webhook secret/signature, origin limits, rate limit, retry/dedup. Automation bounded loop/dedup/idempotency, dry-run and explicit activation, no provider calls in development. Reporting aggregate only authorized data; shared view stores config not data; no permission escalation.
Subscription: change request -> commercial review/proration -> version snapshot -> scheduled or immediate authorized transition -> audit -> renewal/grace/expired/reactivate. Billing-only references, never marks payment settled. Support: create ticket, scoped opt-in support grant, expiring access, revoke, keep staff internal notes private. Export/closure: scoped export, MFA and audit, explicit retention/legal policy and approval; no default destructive offboarding.

## 6. UI system and quality (deliverables 7,15)
Preserve approved Optimus-inspired navy/midnight/charcoal + restrained gold, logo blue gradient in brand contexts; use existing CSS variables, tokens, icons and translations. User spec names Public Sans, while current source also imports Inter via an explicit token; inspect actual use and preserve approved login/UI typography rather than globally removing a font. IBM Plex Sans Arabic; correct RTL logical spacing and reduced motion. Reuse app-shell.tsx, auth access frame, preference toggles, existing buttons/inputs/forms/feedback/dialog/sheet/tab, shared table/toolbar and charts, reusable detail/page header. Platform components should yield domain-neutral presentation component and data adapters, not tenant access to platform queries. Preserve Admin true status, tenant-specific status only if meaningful.
Consolidation sequence: (1) shared 40px controls, touch min 44px on mobile where needed, neutral outlines, no page-wide overflow; (2) adapter for RecordTable + Optimus column state; parity tests for bulk, export, RTL pin, filters/keyboard; (3) tenant-keyed saved views and layouts; allowlisted column IDs, filter DSL no SQL injection; role/org defaults precedence personal > role > org > product default; reset and cross-device conflict feedback; (4) widget registry with validated metric scope and per-user org preference; do not let widget config bypass data access. Keep existing account/browser behavior through explicit migration.
All 21 shared requirement families in matrix (shell, header, search, palette, tables, filters, views, actions, views types, import/export, widgets, forms, detail, timeline, notes, files, approvals, preferences, feedback, labeling). Responsive 320/390/768/1280/1920 widths, no clipping; horizontal table scroll only within table, visible actions; keyboard/escape/labels/focus restoration, noncolor status, contrast, zoom, accessible drag alternative, RTL/mobile charts and Arabic PDF. WCAG 2.2 AA target, not compliance claim.

## 7. Revised 40-sprint roadmap (deliverables 18,20)
Sprint numbers maintained for continuity. P0 before new employee experiences; launch includes core access/business flows, advanced target/scheduling/branch work only with approved scope and proof. Sprints are sequential milestones, not a fixed calendar. Each exits with migration review where relevant, permissions, EN/AR and responsive UX, no silent external effects, CI. Existing features should be upgraded rather than re-created.

| Phase | Sprint | Scope and exit criterion |
|---|---:|---|
| Foundation | 01 | Pin baseline and inventory, approve decisions, baseline fixture/test ledger; confirm branch and current hosted migration state read-only |
| | 02 | Central auth, workspace/portal switch; unavailable states, cache isolation; dual-org tests |
| | 03 | License pools, legacy migration, reservation concurrency & platform provisioning adapters; preserve agreements |
| | 04 | Critical auth/RLS + field protection across every read/write path; negative tests and last-admin serialization |
| Shared UX | 05 | Shared shell/header/sidebar/forms, density, role-aware nav; verify both portals |
| | 06 | Search/palette quick create with backend filtering and role action guards |
| | 07 | RecordTable/Optimus parity, server filters, saved views, scoped exports and mobile actions |
| | 08 | Tenant dashboard registry and default role layouts, safe widget preference storage; no fabricated analytics |
| Org admin | 09 | Resumable owner and employee setup, onboarding checklist & optional skips |
| | 10 | Organization profile/business/localization and tax/branding |
| | 11 | Employee directory/invite/reservation/assignment; capacity & status tests |
| | 12 | Teams/departments; branches optional after scope design; no implied manager access |
| Roles/security | 13 | Role templates, effective permission matrix, delegation and version history |
| | 14 | Extend verified field/record scopes; branch/department only if server enforcement exists |
| | 15 | Security/session/access review and audit UI; preserve per-org revocation |
| | 16 | Owner transfer and offboarding transaction/reassign/seat release, two-admin tests |
| CRM | 17 | Leads list/detail/board, scope, validation and bulk parity |
| | 18 | Excel/CSV mapping/partial retry, duplicate review, public capture robustness |
| | 19 | Contacts/companies profile and related records, no cross-tenant FK |
| | 20 | Qualification/convert contact required, idempotency and optional company/deal |
| Sales | 21 | Deal detail, products, forecast/closure history |
| | 22 | Pipeline settings + Kanban, authorized stage validation, keyboard alternative |
| | 23 | Products/services, cost fields/authorized catalog, optional price lists |
| | 24 | Quote builder/approval/revision/PDF, durable send intent, separate customer response |
| Productivity | 25 | Role dashboards, My Day and Lite assigned work (shared activities) |
| | 26 | Tasks/activity/calendar views and timezone, advanced recurrence gated |
| | 27 | Notes/comments/mentions/files and communication; never grant record access by mention |
| | 28 | Notification preferences and approval center; genuine persisted events |
| Advanced | 29 | Campaign and lead capture analytics; provider sandbox later |
| | 30 | Automation templates, dry-run, bounded execution, opt-in activation |
| | 31 | Custom fields and record layouts, saved preferences, role/org defaults |
| | 32 | Integration settings and test/retry status, encrypted credentials, no mocked connection claims |
| Intelligence/commerce | 33 | Scoped reports/analytics, date/filter export parity; sharing/schedules gated |
| | 34 | Targets, allocations, forecast and personal/team performance from authorized records |
| | 35 | Subscription, license and billing customer views, request workflows, read-only payment status; no auto payment |
| | 36 | Customer support/KB, updates, personal settings, help/onboarding |
| Quality | 37 | All agreed routes responsive EN/AR light/dark, mobile table and focus |
| | 38 | WCAG audit + performance/scale with seeded tenant, query indexes/no N+1, bundle profile |
| | 39 | Full DB + browser role matrix, multi-org, negative access, migrations/rollback, workflows |
| | 40 | QA evidence, documentation, staging plans and launch gate incl backups/provider tests; no deployment until approved |

### Recommended first implementation sprint after roadmap approval
Do not redo the read-only audit. Sprint 01 exit: publish agreed checklist, branch from latest main to organization-upgrade or use existing branch after checking it; compare branch/working tree, don't overwrite user edits. Establish synthetic fixture tenants (two orgs, Full/Lite/Billing/dual membership, owner+two administrators+employees). Baseline existing auth/roles/subscription/CRM against disposable Postgres. Add failing security regression tests for concurrent invitations/removal, inaccessible workspace and direct field access; propose schema and migration before altering data. Sprint 02–04 fix and verify. Keep all organization implementation commits on organization-upgrade; never merge/main/deploy without approval. User owns review.

## 8. Acceptance and release evidence (deliverable 19)
Every feature row requires positive authorized UI and persisted state, denial for no role/license/entitlement, record and field restrictions; record browser/device/language/theme and fixture, expected/actual, test ID, timestamp, commit, environment, pass/fail/not-run. No completion promotion without supporting test. Tests: test/unit, database security, browser signed-in flows, provider isolation.
- Identity matrix: all 14 proposed templates plus existing protected presets/custom, multi-org, platform+tenant, pending/revoked/expired invites, disabled/expired/suspended, trial/grace and eligible billing renewal. Role-specific nav/action + direct API/RPC and storage.
- Data matrix: two tenants, own/team/all/explicit assigned, unrelated team/branch, hidden cost/discount fields through lists/details/search/export/report/PDF, revoke mid-session, role delegation, simultaneous last seat/admin, idempotency, duplicate invite, cross-tenant FK; no secret logs.
- 38 workflows in companion inventory; include create/reassign/conversion/quote states, partial import retry and output parity, auth and MFA, module activation, customer help notes, support expiration, automation retries and safe offboarding.
- UI: desktop/tablet/mobile, light/dark, English/Arabic RTL, focus restoration, reduced motion, 200% zoom, keyboard table/Kanban, form errors/skeleton/empty/error. Screen reader and contrast checks. No horizontal page overflow. Measure build/SSR and P95 on agreed fixture size rather than claim fast.
- Existing commands (package.json and .github/workflows/ci.yml): npm ci; node scripts/check-i18n.mjs; npm run typecheck; npm run lint; npm run format:check; npm run test:unit; disposable tests/db/reset-db.sh ajix_test --seed + npm run test:integration; npm run build; npx playwright install --with-deps chromium; npm run test:e2e. Windows use npm.cmd and isolated DB. Signed-in E2E_EMAIL/PASSWORD synthetic accounts needed; never test against shared production data. Run npm audit without forced downgrade; verify lockfile.
- End-to-end providers/hosted restore: approved isolated Supabase, signed test storage; scoped email sink, Meta sandbox and scheduler; no outbound without explicit authorization; restore DB and objects to separate target, verify auth/tenant/PDF. Production readiness docs may lag implementation; use source/current evidence.

## 9. Decisions to approve
1. Confirm migration preserves existing package/version/contracts; proposed Standard price/name and Lite/billing-only terms are not hardcoded.
2. Agree Full/Lite/Billing-only capability ceiling, billing access in expired/suspended states, annual Lite and proration/tax policy; no silent new price.
3. Agree initial release vs advanced: prioritize core access/workflows, role templates, My Day, customer billing/help; branch scope, full dashboard designer, advanced reports/schedules, automation extensions gated.
4. Approve starting read-only baseline + proposed branch implementation sequence. No production deploy/migration/provider or purchase in this roadmap.

Deliverables index: 01 repository status §1–2; 02 Super Admin gaps §1; 03–04 IA §3; 05–07 feature matrix; 08 dashboards §3; 09 permission matrix companion + §4; 10 auth §4; 11 licensing §4; 12–13 onboarding/offboarding §5; 14 database/API §1,4,5; 15 design §6; 16 security §4; 17 completion matrix companion; 18 roadmap §7; 19 acceptance §8; 20 first sprint §7. Estimates in feature matrix are relative complexity, not delivery dates.
