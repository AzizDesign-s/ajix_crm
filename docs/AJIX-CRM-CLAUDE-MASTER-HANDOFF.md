# AJIX CRM — CLAUDE CODE MASTER HANDOVER PROMPT
**Checkpoint: 26 December 2026, 16:25 UAE (UTC+04:00)**

> Copy this complete document into Claude Code with the original AJIX CRM folder open. The appendix is generated from the exact current 882-row feature acceptance ledger, not an estimate. The objective is to continue the existing implementation, not rebuild it.

## 1. Your assignment

Act as the senior full-stack product engineer and QA lead for AJIX CRM, a multi-tenant modular SaaS CRM for AJIX Technologies. Continue the approved 40-sprint Organization Admin and Employee Workspace roadmap from its current local checkpoint to 100% functional implementation and signed-in acceptance. Reuse the existing application, architecture, database schema, reusable design system, and completed Super Admin implementation. Finish the remaining requirement IDs rather than redoing completed features. Work in logical grouped slices, prioritize high-value dependencies, and preserve existing behavior. The owner wants functional development and verification first, then a separate UI/UX refinement and review. Do not claim 100% prematurely.

### Repository and working environment (IMPORTANT)

- Canonical local Windows folder: `E:\Portfolio-Project\AJIX-CRM-v1.0.0`
- Current local branch: `organization-consolidated`; HEAD/base commit: `3e1e272`.
- GitHub remote: https://github.com/AzizDesign-s/ajix_crm
- The original folder already contains the consolidated work. The prior AJIX-CRM-UI checkout was retired safely. **Use the original folder only.** Do not clone a fresh GitHub copy and assume it contains the latest files. Current substantial modifications, additions and staged/untracked files are locally saved and have not been pushed; preserve them. Never reset, clean, overwrite, delete, or recreate the project folder. Inspect the existing working tree first.
- User's review server is localhost port 3000, using the already configured development Supabase project. The development schema mismatch / “could not load” problem was repaired and the banner cleared. Core CRM records may be empty because no fake customer data was inserted into the hosted project; empty is not an error. Preserve the user's review server and original environment configuration. Do not change credentials, expose secrets, or perform new hosted migrations without the owner's specific review and approval.
- Separate, isolated synthetic QA harness: `E:\AJIX-Local-Auth-QA-20261224`. This is a test harness, not the product folder. The local-only marker is `qa-scope.json`. Verify exact loopback binding before any test writes: Supabase API 127.0.0.1:55421, PostgreSQL 127.0.0.1:55422, local mail 127.0.0.1:55424, application 127.0.0.1:3188. Existing QA Docker project is ajix-auth-qa-compose-20261224. Use only synthetic test users/organizations and narrowly scoped test fixtures. Copy only intended source files into the QA harness; never copy .env files or .git from the product. Use normal test sign-in, valid MFA where required, and existing fixture setup without printing secrets. Follow repository safety gates; never reset an existing database.
- Aira's scheduled editing is paused for this handover to avoid concurrent modifications. Claude is now the active coding agent until the owner gives further direction.

### Read these authoritative local files first

1. `docs/ORGANIZATION-UPGRADE-CHECKPOINT.md` (latest chronological verified evidence; read the tail and relevant older entries).
2. `docs/ORGANIZATION-FEATURE-ACCEPTANCE.csv` (exact current requirement ledger for all 882 IDs).
3. `docs/ORGANIZATION-ACCEPTANCE-LEDGER.md` and `docs/ORGANIZATION-ACCEPTANCE-RUNBOOK.md` (acceptance criteria and verification gates; old branch/status statements are superseded by the latest checkpoint).
4. `docs/organization-roadmap-source/AJIX-Organization-Workspace-Roadmap.md` (approved 40 sprints).
5. `docs/organization-roadmap-source/AJIX-Feature-Gap-Matrix.csv` (immutable approved 882-row requirements; 25 detailed columns).
6. `docs/organization-roadmap-source/AJIX-Proposed-Permission-Matrix.csv` (role and scope requirements).
7. `docs/ORGANIZATION-CANONICAL-FOLDER-HANDOFF.md`, `docs/ORGANIZATION-CONSOLIDATION-REVIEW.md`, `docs/ORGANIZATION-DEVELOPMENT-PREVIEW.md`, `docs/ORGANIZATION-UPGRADE-REVIEW.md`, and `docs/ORGANIZATION-DEVELOPMENT-BASELINE-FINGERPRINT.json` where relevant.

The source requirement matrix defines intended product scope. The evolving acceptance CSV and latest checkpoint define actual evidence. Do not use old baseline prose or GitHub main as current progress.

## 2. Verified checkpoint (not a release-completion claim)

- Requirements reviewed: **882/882**.
- Functionality implemented: **594/882 = 67.3%**.
- Of the 594: **76 implemented with some signed-in acceptance incomplete; 518 implemented but signed-in acceptance not run**. Do not treat either status as full release certification.
- Outstanding implementation: **269 Partial + 19 Not evidenced = 288 gaps**. These include missing functionality, incomplete workflows, and requirements with insufficient evidence. See the generated appendix of all 288 IDs below.
- Full canonical test regression: **813/813 unit tests in 294 files passed** after the last billing changes.
- Strict TypeScript, scoped ESLint and Prettier, optimized isolated QA production build passed. **3,911 English and Arabic locale keys each, zero mismatches**.
- **320 local migration files**, local migration dry-run reported **0 pending**. The most recently recorded standard isolated DB check suite was 125/125; do not represent it as a fresh verification of changes made since that suite.
- Normal English desktop and Arabic mobile synthetic acceptance has verified many individual workflows, but full acceptance across all 14 role templates, license types and record/field scopes is still incomplete. Some approved restricted commercial runtime and provider integration scenarios are gated.
- Original-folder consolidation and approved development database repair: complete. No further hosted migration, production/staging deployment, Git push, provider sends or real-customer changes were made during the subsequent feature work.

### Functionality already implemented / verified locally (preserve, do not rebuild)

- Centralized Supabase login, workspace resolution, MFA flows, role/capability landing navigation, workspace selector, default/recent workspace preference and tenant-aware switching controls.
- Organization directory, teams, departments and branch profile/operating-hours/history foundation. Employee directory export, work metadata, activity/history, hierarchy, invitations, offboarding previews, seat reservation/availability safeguards and delegated protected-role foundation.
- Permission-based customer application, navigation, record scopes, field restrictions, audit history, tenant/record checks, protected administrator and ownership safeguards. Explicit record and field enforcement must continue at the server/database, not only through UI visibility.
- Leads, contacts, companies, deals, pipeline boards and core qualification/conversion, duplicate review, record lifecycle/archive/restore, imports/exports, tags, notes and history. Company classification filters, typed primary/billing/shipping addresses, localized contact preference/opt-out and linked CRM compose verified. Manual round-robin lead preview/confirm rotates eligible owners and retains configured strategy/capacity; the actual post-assignment timeline null-metadata crash was fixed. Team-specific round-robin still pending.
- Products/services, price lists, product-image gallery, cost separation and private internal unit-cost view/update controls; actual owner cost edits and ordinary scoped product access without cost verified. Quotations, versions, internal approvals, financial calculation, PDF foundations, customer response, accepted/approved metrics and retry-safe email journal scaffolding. External provider sends still deferred.
- Tasks/activities, reminders, calendar, participants, comments/notes, attachments, timeline and productivity views. Full task attachment operations verified locally; restricted Lite attachment and full scheduling workflow pending.
- Marketing/campaign foundation, website capture configuration and assignment, exact local fictional lead capture, campaign owner fallback, notification, bounded webhook history, UTM reporting and qualification rate. Existing Meta connector foundations are not proof of a live provider integration.
- Dashboards and authorized scoped metrics, own/team forecasting, target comparisons, report filtering, independent period and fiscal-year targets, hidden-field restrictions, saved personal views/layouts and role-aware widgets. Do not fabricate aggregate totals or mix currencies.
- Subscription package comparisons and change inquiries, billing invoice views/PDF/recorded payments, due reminders, exact outstanding/overdue/upcoming invoice counts, separate currency totals when the complete data cohort is available, and an explicitly limited Billing-only summary. Full authorized billing page opens a blank billing-category support draft; this does not create/send a ticket.
- Application includes localized EN/AR, light/dark, responsive reusable components, shared navigation, table/create/detail patterns and the approved AJIX design language. Final UI/UX phase has not begun separately.

## 3. Product and architecture constraints

- AJIX CRM is one modular customer application shared by Organization Admin and Employee Workspace. Super Admin is the AJIX internal experience, not a separate customer product. No role selection during login; resolve identity, verified account/MFA, membership, subscription, license, entitlement/activation, role, action/record/field scope and business rules. Multiple memberships must remain tenant-isolated.
- Stack: existing Next.js App Router, React, TypeScript, Tailwind v4, Supabase Auth/Postgres with SQL-first migrations and RLS, reusable component library and existing validation, forms, tables, jobs and i18n. Follow package.json and lockfile; do not replace architecture or introduce a parallel app.
- UI: UAE-first, global later; English and Arabic with RTL, light/dark, desktop/tablet/mobile, existing AJIX design tokens and reusable components. Preserve existing Super Admin and approved sign-in layouts. Final Figma-led UI improvement is a separate phase after functional completion/review.
- Preserve the existing 18-module customer registry and approved IA. Packages, entitlements and activation are separate with versioned contracts and dependency checks. Roles are authorization, licenses are commercial feature access. Do not hardcode proposed pricing or change active contracts.
- Full user, Lite user (assigned work only) and Billing-only admin (restricted subscription/invoices/receipts, not operational CRM). Active commercial runtime must remain gated until explicitly approved. Pending invitations reserve seats; concurrency must respect capacity and enforce eligibility. Deactivation releases usable seats without silently reducing contract billing quantity.
- 14 recommended role templates: Organization Owner, Organization Administrator, General Manager, Sales Manager, Sales Executive, Marketing Manager, Marketing Executive, Finance Manager, Operations Manager, Customer Support Agent, Standard Employee, Lite Employee, Auditor, Billing Administrator. Test custom roles and multi-workspace membership as well. Use the exact proposed permission matrix, current package/module, license, and action/record/field authorization. Owner/role/field, scope and data isolation must be correct. Test allowed and denied cases normally; do not artificially broaden permissions to make a test pass.
- UAE defaults should preserve configured currency/timezone and locale, not silently convert mixed currencies. Manual commercial provisioning and billing first; no live payment gateway, automated charging or provider settlement unless approved. All sensitive fields, document paths, exports, reports, audit changes, search suggestions and local caches must follow the same current authorization as their source records.

## 4. Pending work: prioritized execution plan, not a replacement for the matrix

### Priority A — identity, organization, employees and license foundations
Complete remaining employee avatar/profile, onboarding and invitation lifecycle, account/session review, safe administrative session actions, license assignment and reassignment, seat pools/limits and pending invitations, team/department-specific round-robin, branch linkage and scoped reporting/pipelines/targets, role compatibility and conflict explanation. Marketing Manager and Executive template scopes are a known gap: current catalogue does not support the approved Own/Team marketing access as intended; prepare safe row-scoped backend and projections, not blanket org access. Concurrency, last active administrator safeguards, owner transfer, offboarding, MFA and genuine restricted-license acceptance are important dependencies.

### Priority B — sales and productivity
Finish pipeline lifecycle/create/edit/archive, industry/default pipelines, stage requirements/order/color and stage-specific permissions; complete currency-specific full pipeline value, stage transition/conversion and targets. Verify complete lead-deal-quotation lifecycle, immutable revisions, independent approvals, templates and authorized customer response. Finish segmentation, advanced records/tables/filters/forms, import/export parity, additional task/reminder scheduling, meetings/calendars, restricted Lite attachments, personal My Day/My Tasks/My Performance/My Approvals, approvals/timelines/documents/notes/search and notification behavior.

### Priority C — marketing, capture, automation and communication
Complete scoped marketing access, campaign lifecycle/owner reassignment, source and attribution workflows, approved Meta/website/Excel capture, automation worker, event/scheduled rule semantics, limits, retries, loop prevention, history/audit, assignment/task/follow-up/notification/field/tag actions and authorized communications. External Meta, email provider and sandbox activation need separate approved setup. Do not deliver real emails or trigger real campaigns.

### Priority D — analytics, reports, customization and dashboard
Complete full report catalogue/dimensions, comparisons, drill-down, Excel/PDF, custom builder and saved definitions, schedule/share reauthorization, advanced forecast/target allocation, revenue/lead/deal goals, dashboards/widgets and layout defaults; custom fields, required/conditional validation, business rules, branding and reset. Scope all aggregates to exact current tenant, record and field access. Verify no dropped filters, no hidden data inference and no false zero; keep currencies separate.

### Priority E — subscription, billing, integrations and support
Complete approved package/licensing commercial workflows, seat classes and reallocation, Billing-only current subscription/invoice/payment/receipt access, billing contact/address, approved instructions (never invent bank details), reminder lifecycle, complete billing history, restricted authorized support handoff and help center; integrations configuration, support authorization, audit and recovery. A limited Billing-only projection is not a complete all-invoice total. No real financial/payment changes, customer provisioning, data migration or provider sends.

### Priority F — security and complete quality acceptance
Finish signed-in acceptance across all 14 role templates and three license classes, exact role/record/field/tenant access, workflow lifecycle, authorization consistency, current-workspace switching, positive/negative tests across two synthetic organizations, legitimate authenticated UI/API/DB access and denial through supported test suites. Validate responsive EN/AR and dual themes. Do not count unit tests, mock claims, RLS-only or public-route smoke tests as actual signed-in acceptance.

### Priority G — final UI/UX phase
Only after functional completion and Aji's review, work page-wise using existing approved AJIX design system and Figma references; polish layout, components, transitions, responsiveness, RTL, accessibility, contrast, keyboard interactions, states, tables/forms/detail screens and performance. Do not change product IA or working functionality to redesign prematurely.

## 5. Execution protocol and quality gates

1. Inspect the actual local worktree and confirm it is the canonical folder and branch. Preserve all uncommitted/staged/untracked work. Re-read the exact ledger and latest checkpoint; reconcile 882 unique feature IDs and state classifications. Do not copy stale source from GitHub or a retired folder.
2. Select grouped dependency-aware missing/partial ID slices rather than treating all features as independent. Review relevant schema, route, permission and existing tests. Implement only needed changes using shared components and existing patterns. Do not remove completed features or generate duplicate infrastructure. Prefer reversible, additive source changes; propose a reviewed migration batch separately when schema change is necessary.
3. Run focused unit/model tests, strict TypeScript, scoped lint/format and necessary isolated DB tests. Run actual signed-in, normal synthetic workflow(s) in English desktop and Arabic mobile and confirm persistence after reload. Validate negative permitted-role and cross-tenant fixture cases using existing test framework; verify non-exposure of fields/search/export/report data. Use documented local QA safety scope. Keep tests entirely synthetic, and remove test fixtures carefully after evidence; do not alter actual users, invoices, company records, subscriptions, credentials, provider jobs or hosted data.
4. Update `docs/ORGANIZATION-FEATURE-ACCEPTANCE.csv` only for exact feature IDs with observed evidence. Preserve all 882 unique IDs and source fields. Record actual named test/report, fixture scope, time, source snapshot and remaining acceptance. A partial requirement stays Partial; if implemented but actual signed-in acceptance has gaps, use the proper existing disposition rather than claiming fully completed. Update `docs/ORGANIZATION-UPGRADE-CHECKPOINT.md` after each meaningful slice with results, skipped/failed cases, exact local baseline and next task.
5. At logical milestones run `npm run test:unit -- --reporter=dot`, strict TypeScript, ESLint, Prettier, locale parity, optimized local build, applicable local integration suites, migration dry-run and real signed-in browser tests. Respect repository's explicit disposable database guards and avoid unsafe workarounds. Preserve user's localhost3000. If a test fails, fix the genuine underlying issue and rerun rather than hiding it.
6. No GitHub push, deployment, staging, production, real provider sends, live scheduled jobs, real customer writes or additional hosted Supabase migrations without Aji's explicit approval. Never reset or clean a database or modify another tenant. Do not invent commercial, banking or contractual settings. Preserve the user’s .env configuration and never print keys, passwords or tokens. The previous approved development migration is complete; **new changes are not automatically approved for hosted execution**. 
7. Keep Aji's updates concise: implemented/partial/not-evidenced counts, tests passed/failed/skipped, genuine signed-in coverage, exact remaining work and blockers. Provide a full handoff/checkpoint before the next phase. Do not label the project 100% on the basis of code or percentage alone.
8. Completion gate: all agreed functional requirements implemented, every requirement classified with evidence and actual authorized role/license acceptance, all applicable local gates pass, no broken screens or false data, reviewed remaining externally dependent items explicitly documented, and Aji reviews the original local folder. External/staging/production release steps require distinct approval and are not part of current local acceptance. After functional review, proceed with the separate UI/UX phase only as the owner requests.

### Start now

First read the current local acceptance CSV and checkpoint, verify repo and test baseline, identify the highest-dependency outstanding work, then implement and test the next logical slice. Do not simply produce another plan or restart at sprint 1. Continue through the 288 unresolved implementation gaps and all remaining acceptance checks. Maintain evidence for each ID. If an owner decision (commercial policy or external activation) is genuinely needed, document it precisely and proceed with independent local work. 

## Appendix A — Current module-by-module implementation counts

Implemented is not full signed-in release acceptance. All remaining implementation counts are shown below.

| Module | Total | Implemented | Partial | Not evidenced |
|---|---:|---:|---:|---:|
| Activity timeline | 10 | 6 | 4 | 0 |
| Application shell | 20 | 14 | 6 | 0 |
| Approval center | 8 | 4 | 3 | 1 |
| Audit logs | 10 | 2 | 8 | 0 |
| Authentication | 21 | 14 | 6 | 1 |
| Automation | 17 | 8 | 9 | 0 |
| Branches | 10 | 7 | 2 | 1 |
| Calendar | 13 | 10 | 3 | 0 |
| Command palette | 9 | 7 | 2 | 0 |
| Communication | 13 | 9 | 1 | 3 |
| Companies | 13 | 13 | 0 | 0 |
| Contacts | 15 | 14 | 1 | 0 |
| Content UX | 12 | 7 | 5 | 0 |
| Core workflow acceptance | 38 | 23 | 15 | 0 |
| Customization | 15 | 7 | 7 | 1 |
| Dashboard | 31 | 27 | 4 | 0 |
| Dashboard builder | 8 | 4 | 4 | 0 |
| Deals | 23 | 21 | 2 | 0 |
| Documents/files | 11 | 8 | 3 | 0 |
| Employee management | 38 | 31 | 5 | 2 |
| Employee navigation and My Day | 14 | 6 | 7 | 1 |
| Feedback | 14 | 8 | 6 | 0 |
| Filters | 11 | 4 | 7 | 0 |
| Forms | 18 | 8 | 10 | 0 |
| Global header | 11 | 7 | 4 | 0 |
| Global search | 22 | 19 | 3 | 0 |
| Import/export | 14 | 9 | 5 | 0 |
| Integrations | 12 | 5 | 6 | 1 |
| Leads | 30 | 29 | 1 | 0 |
| License architecture | 14 | 4 | 9 | 1 |
| Marketing/lead capture | 17 | 13 | 4 | 0 |
| Multi-workspace | 11 | 7 | 4 | 0 |
| My approvals | 5 | 2 | 3 | 0 |
| My performance | 9 | 4 | 5 | 0 |
| My tasks | 9 | 5 | 4 | 0 |
| Notes/comments | 8 | 2 | 4 | 2 |
| Notifications | 8 | 4 | 4 | 0 |
| Organization profile | 27 | 23 | 4 | 0 |
| Organization settings | 15 | 12 | 3 | 0 |
| Personal preferences | 11 | 6 | 5 | 0 |
| Personal workspace | 10 | 6 | 4 | 0 |
| Pipelines | 16 | 9 | 7 | 0 |
| Products/services | 18 | 18 | 0 | 0 |
| Quotations | 29 | 25 | 4 | 0 |
| Record details | 15 | 7 | 8 | 0 |
| Reports and analytics | 14 | 7 | 7 | 0 |
| Roles and permissions | 21 | 16 | 4 | 1 |
| Saved views | 7 | 3 | 4 | 0 |
| Security | 15 | 6 | 8 | 1 |
| Subscription billing | 11 | 6 | 5 | 0 |
| Subscription/licenses | 13 | 9 | 3 | 1 |
| Support/help | 11 | 8 | 3 | 0 |
| Table actions | 9 | 2 | 6 | 1 |
| Targets/performance | 9 | 5 | 4 | 0 |
| Tasks/activities | 21 | 19 | 2 | 0 |
| Teams and departments | 15 | 13 | 1 | 1 |
| Universal table | 14 | 10 | 4 | 0 |
| View types | 7 | 5 | 2 | 0 |
| Widget library | 12 | 7 | 5 | 0 |
| **TOTAL** | **882** | **594** | **269** | **19** |

## Appendix B — All 288 outstanding implementation IDs (generated from current ledger)

Use the exact ID to consult the original source matrix and its detailed backend, UI, permission, dependency and acceptance criteria. The remaining-acceptance text is inherited from the current ledger and may need refinement after inspecting current source.

### Activity timeline (4 pending)
- **U15-004 — Notes/files** [Partial, P1, S27]: Verify note and file lifecycle timeline.
- **U15-005 — Assignments** [Partial, P1, S27]: Verify assignment-specific events and actor.
- **U15-007 — Comments** [Partial, P1, S27]: Verify comments and edits in timeline.
- **U15-008 — Approval/quote/conversion/automation** [Partial, P1, S27]: Verify each lifecycle event in appropriate history.

### Application shell (6 pending)
- **U01-013 — Search** [Partial, P1, S05]: Decide whether separate sidebar-only search remains necessary; verify navigation search.
- **U01-015 — Pin/reorder** [Partial, P1, S05]: Verify favorite reorder; decide whether full nav reorder is needed.
- **U01-016 — Subnavigation** [Partial, P1, S05]: Check consistent module subnavigation coverage.
- **U01-017 — Breadcrumb** [Partial, P1, S05]: Review actual workspace detail/create coverage.
- **U01-018 — Recently visited/viewed** [Partial, P1, S05]: Verify recent entry behavior and remaining sidebar placement.
- **U01-020 — Persistent preferences** [Partial, P1, S05]: Verify required server/device preference coverage separately.

### Approval center (4 pending)
- **U18-003 — Inbox/submitted/approved/rejected/changes** [Partial, P1, S28]: Verify each decision status and filters.
- **U18-006 — Notification/reminders/deadline** [Partial, P1, S28]: Verify notification and due date workflow.
- **U18-007 — Delegation** [Not evidenced, P1, S28]: Define delegation rules and UX.
- **U18-008 — Audit** [Partial, P1, S28]: Verify approval lifecycle in audit history.

### Audit logs (8 pending)
- **25-002 — Append-only events** [Partial, P1, S15]: Full lifecycle and immutable event retention evidence not established.
- **25-003 — Employee/login/invite/role/permission events** [Partial, P1, S15]: Prove specific fictional event coverage; login history separately pending.
- **25-004 — Record create/update/delete/reassignment** [Partial, P1, S15]: Verify normal fictional event evidence for each entity/action.
- **25-005 — Import/export** [Partial, P1, S15]: Confirm ordinary fictional import/export audit events and visible history.
- **25-006 — Quotation approval** [Partial, P1, S15]: Verify fictional approval events and localized audit display.
- **25-007 — Subscription/settings/integrations/support** [Partial, P1, S15]: Verify normal fictional event coverage per category.
- **25-008 — Before-after** [Partial, P1, S15]: Define authorized safe before/after presentation and verify ordinary fixture.
- **25-010 — Advanced filters/export** [Partial, P1, S15]: Advanced filters and dedicated permitted audit export not established.

### Authentication (7 pending)
- **A01-004 — Accept invitation** [Partial, P1, S02]: Actual invited account acceptance and mailbox enrollment fixture pending.
- **A01-005 — Create password** [Partial, P1, S02]: Verify new fictional identity enrollment and password creation on local Auth.
- **A01-009 — Email verification** [Partial, P0, S02]: Complete local fictional email verification behavior not run.
- **A01-010 — MFA recovery** [Not evidenced, P0, S02]: Define recovery process with verified identity and local test setup before implementation.
- **A01-013 — Invalid/revoked/expired invitation** [Partial, P0, S02]: Verify normal invalid/expired/revoked fictional feedback using isolated Auth.
- **A01-015 — Subscription expired** [Partial, P0, S02]: Verify isolated fictional expired subscription and authorized available functionality.
- **A01-020 — Device/active sessions** [Partial, P0, S02]: Verify fictional session view; distinct live device or active session status remains pending.

### Automation (9 pending)
- **20-006 — Worker** [Partial, P1, S30]: Verify isolated business workflows only after suitable local fixture setup.
- **20-007 — Duplicate/template** [Partial, P1, S30]: Verify approved reusable template and duplicate expectations.
- **20-009 — Scheduled/event rules** [Partial, P1, S30]: Verify approved schedule behavior only with isolated fixture.
- **20-011 — Retry** [Partial, P1, S30]: Confirm intended local retry workflow; no live retry.
- **20-012 — Loop prevention** [Partial, P1, S30]: Verify ordinary bounded business workflow outcomes in isolation.
- **20-013 — Limits** [Partial, P1, S30]: Confirm commercial quota limits and local enforcement.
- **20-014 — Usage/audit** [Partial, P1, S30]: Verify local reporting and ordinary usage counters.
- **20-016 — Assignment/task/follow-up/notification/field/tag actions** [Partial, P1, S30]: Verify each supported ordinary action on isolated dummy records.
- **20-017 — Email delivery** [Partial, P1, S30]: Verify mocked/local provider behavior only, defer provider acceptance to approved review.

### Branches (3 pending)
- **05-005 — Employees/teams** [Partial, P2, S12]: Verify employee assignment and scope of team linkage requirement.
- **05-007 — Branch records/pipelines/targets/performance/reports** [Partial, P2, S12]: Review separate branch pipelines, targets, deal/performance/report dimensions.
- **05-008 — Access restrictions** [Not evidenced, P2, S12]: Keep branch access scope inactive pending design and verification.

### Calendar (3 pending)
- **15-007 — Reminder** [Partial, P1, S26]: Verify reminder notification behavior.
- **15-010 — Participants** [Partial, P1, S26]: Participant availability and calendar assignment visibility semantics, additional roles and actual field-rule editor acceptance still pending; external invitation/provider delivery deferred.
- **15-011 — Notifications** [Partial, P1, S26]: Verify in-app reminders and settings.

### Command palette (2 pending)
- **U04-003 — Create lead/contact/company/deal/quote/task** [Partial, P1, S06]: Verify activity creation task selection or add dedicated task quick action.
- **U04-004 — Schedule/log call** [Partial, P1, S06]: Verify activity form or add explicit actions if needed.

### Communication (4 pending)
- **16-005 — Provider delivery/failure** [Partial, P1, S27]: Verify sandbox delivery/failure later.
- **16-011 — WhatsApp Business** [Not evidenced, P2, S27]: Deferred external integration; confirm approved launch scope.
- **16-012 — Google Workspace** [Not evidenced, P2, S27]: Deferred provider integration; confirm approved scope.
- **16-013 — Microsoft 365** [Not evidenced, P2, S27]: Deferred provider integration; confirm approved scope.

### Contacts (1 pending)
- **08-010 — Segmentation/tags/custom fields** [Partial, P1, S19]: Verify tag/field workflows and remaining segmentation views.

### Content UX (5 pending)
- **U21-003 — Titles/subtitles/terminology** [Partial, P1, S37]: Do final editorial and locale review.
- **U21-006 — Tooltips/icons** [Partial, P1, S37]: Review icon-only controls, hover/focus tooltips and screen-reader names.
- **U21-008 — Metric defs** [Partial, P1, S37]: Verify metric definitions and matching source values.
- **U21-011 — Warnings/permission** [Partial, P1, S37]: Review ordinary unauthorized/disabled states and localization.
- **U21-012 — EN/AR parity** [Partial, P1, S37]: Verify route-level Arabic parity, layout and actual rendered copy.

### Core workflow acceptance (15 pending)
- **W-002 — Organization Owner invitation** [Partial, P1, S39]: Actual new-account mailbox enrollment and acceptance remain deferred.
- **W-003 — Employee invitation** [Partial, P1, S39]: Verify complete synthetic invited-account journey on local Auth.
- **W-004 — User license allocation** [Partial, P1, S39]: Verify complete local licensed-user allocation and lifecycle.
- **W-007 — Employee record reassignment** [Partial, P1, S39]: Verify complete reassignment and defined unsupported/blocking entities on fictional fixtures.
- **W-010 — Meta Ads lead capture** [Partial, P1, S39]: Live Meta authorization and external provider acceptance deferred.
- **W-020 — Pipeline progression** [Partial, P1, S39]: Verify normal stage progression and validation across required fields.
- **W-024 — Quotation delivery** [Partial, P1, S39]: Actual external provider delivery deferred; verify local manual delivery status only.
- **W-030 — Marketing automation** [Partial, P1, S39]: Verify supported fictional workflow execution, no live jobs.
- **W-031 — Subscription upgrade** [Partial, P1, S39]: Verify complete synthetic commercial transition under local isolated fixture.
- **W-032 — Subscription downgrade** [Partial, P1, S39]: Verify synthetic downgrade dependency and retained data workflow.
- **W-033 — Additional license purchase** [Partial, P1, S39]: Verify local request lifecycle; no actual purchase or settlement.
- **W-034 — Subscription expiration** [Partial, P1, S39]: Verify synthetic expiration behavior and visible subscription state.
- **W-035 — Subscription reactivation** [Partial, P1, S39]: Verify fictional reactivation and restored authorized workspace.
- **W-037 — Organization data export** [Partial, P1, S39]: Verify agreed fictional dataset and file contents; general full-org export separate.
- **W-038 — Organization offboarding** [Partial, P1, S39]: Define approved reversible offboarding and local synthetic data retention; do not purge real data.

### Customization (8 pending)
- **21-002 — Custom fields** [Partial, P1, S31]: Verify create/use across agreed entities and field types.
- **21-005 — Field types/sections/required/validation** [Partial, P1, S31]: Verify supported type operations and specify additional validation/sections.
- **21-007 — Branding** [Partial, P1, S31]: Verify organization logo and approved brand scope.
- **21-009 — Reset** [Partial, P1, S31]: Confirm which resets are appropriate and non-destructive.
- **21-011 — Conditional visibility** [Partial, P2, S31]: Define supported administrative conditional rule scope.
- **21-012 — Record layout** [Not evidenced, P2, S31]: Define safe reusable record layout options and expected persistence.
- **21-013 — Business rules** [Partial, P2, S31]: Verify ordinary configured rule behavior; define additional supported rules.
- **21-015 — Org and role default layouts** [Partial, P2, S31]: Verify supported entity defaults and remaining scope.

### Dashboard (4 pending)
- **01-013 — Interactive charts** [Partial, P1, S33, S08]: Verify actual chart interactions, focus, mobile and drill-down.
- **01-015 — Dashboard variants** [Partial, P1, S33, S08]: Review each executive/admin/sales/marketing/team/personal variant requirement separately.
- **01-022 — Employee/team/department/marketing performance** [Partial, P1, S33, S08]: Review actual department/marketing/employee/team breakdown widgets against approved matrix.
- **01-028 — Dashboard export** [Partial, P2, S33, S08]: Confirm approved dashboard export format/scope beyond count-only CSV (full dashboard/PDF/financial or chart export), additional authorized role and localized label expectations, direct audit history presentation.

### Dashboard builder (4 pending)
- **U11-002 — Add/remove/hide/duplicate** [Partial, P1, S08]: Verify or implement supported duplicate/add controls.
- **U11-004 — Widget library/grid** [Partial, P1, S08]: Verify desired widget library and grid controls.
- **U11-005 — Multiple/create/rename/duplicate/delete/default** [Partial, P1, S08]: Verify named layout persistence and default selection.
- **U11-006 — Role/team/personal/share** [Partial, P1, S08]: Verify authorized role/team sharing workflow if approved.

### Deals (2 pending)
- **10-022 — Performance** [Partial, P1, S21]: Reconcile target/performance and drill-down expectations.
- **10-023 — Import/export parity** [Partial, P1, S21]: Verify import support and exact export parity.

### Documents/files (3 pending)
- **U17-007 — History/size** [Partial, P1, S27]: Verify file history and metadata details.
- **U17-008 — Usage** [Partial, P1, S27]: Verify displayed storage usage matches fixture.
- **U17-011 — Audit** [Partial, P1, S27]: Verify file upload/delete/metadata audit history.

### Employee management (7 pending)
- **03-013 — Photo** [Partial, P0, S11, S16]: Review employee directory actual avatar display and local storage prerequisite.
- **03-021 — Account/invitation status** [Partial, P0, S11, S16]: Partial: verify delegated authorized Manager/Auditor read scope and restricted license denial, actual local lifecycle accept/revoke/expiry and direct tenant RLS. No expanded grants or provider delivery.
- **03-022 — Resend** [Not evidenced, P0, S11, S16]: Review existing invitation workflow and implement ordinary secure resend when local mail fixture available.
- **03-032 — Last login/MFA/session visibility** [Partial, P0, S11, S16]: Verify ordinary MFA review and approved session/last-login display.
- **03-033 — Password reset** [Not evidenced, P0, S11, S16]: Review required reset workflow without exposing credentials.
- **03-034 — Scoped session revoke** [Partial, P0, S11, S16]: Verify intended employee-specific revoke workflow in isolated local environment.
- **03-035 — License type and allocation** [Partial, P0, S11, S16]: Verify actual seat classes/commercial provisioning and ordinary reassignment.

### Employee navigation and My Day (8 pending)
- **E01-003 — My Dashboard/Day/Leads/Contacts/Companies/Deals/Quotes/Tasks/Activities/Calendar/Approvals/Notifications/Reports/Performance/Documents/Profile/Help** [Partial, P1, S25]: Check each role and available module destination.
- **E01-004 — Greeting** [Partial, P1, S25]: Verify or add localized personalized greeting.
- **E01-007 — Recent assigned/updated** [Partial, P1, S25]: Verify signed-in rendering, record visibility, and a distinct timestamp for reassignment; generic updates do not prove when an assignment occurred.
- **E01-008 — Pending approval** [Partial, P1, S25]: Verify assigned approver inbox and personal My Day queue.
- **E01-010 — Priority customers** [Not evidenced, P1, S25]: Confirm approved priority-customer definition and view.
- **E01-011 — Notifications** [Partial, P1, S25]: Verify intended My Day notification summary.
- **E01-012 — Target/progress** [Partial, P1, S25]: Verify inline personal progress if required.
- **E01-013 — Quick actions** [Partial, P1, S25]: Verify permitted quick create actions.

### Feedback (6 pending)
- **U20-006 — Success/error/warning/info toast** [Partial, P1, S05]: Verify all toast categories and locale accessibility.
- **U20-008 — Skeleton/spinner/progress** [Partial, P1, S05]: Verify ordinary loading/progress coverage.
- **U20-010 — Job/clipboard** [Partial, P1, S05]: Verify copy feedback and job state across relevant features.
- **U20-012 — Session/reauth** [Partial, P1, S05]: Verify actual local auth session-expiry flow.
- **U20-013 — Conflict/unsaved/undo** [Partial, P1, S05]: Verify ordinary conflict and undo behavior for enabled workflows.
- **U20-014 — Accessible announcements** [Partial, P1, S05]: Verify screen-reader and focus behavior end to end.

### Filters (7 pending)
- **U06-004 — Column search** [Partial, P1, S07]: Identify justified searchable columns and avoid duplicate controls.
- **U06-005 — Quick filters** [Partial, P1, S07]: Verify per-module relevant lenses.
- **U06-006 — Advanced builder** [Partial, P1, S07]: Verify builder on those routes and scope remaining entities.
- **U06-007 — AND/OR/nested** [Partial, P1, S07]: Confirm supported grouping and whether additional nesting is needed.
- **U06-008 — Team/department/branch** [Partial, P1, S07]: Verify actual available filters per role and scope.
- **U06-009 — Numeric/currency/boolean/empty** [Partial, P1, S07]: Verify needed numeric/currency/Boolean/empty filters per entity.
- **U06-011 — Save/rename/duplicate/delete/default/share** [Partial, P1, S07]: Verify entity-specific private and default behavior before considering sharing.

### Forms (10 pending)
- **U13-003 — Validation client/server** [Partial, P1, S05, S07]: Confirm each ordinary form action uses validated schema.
- **U13-004 — Searchable controls** [Partial, P1, S05, S07]: Implement/search only justified high-cardinality pickers.
- **U13-008 — Optional/count** [Partial, P1, S05, S07]: Verify optional labels in EN/AR; define appropriate per-field count limits.
- **U13-009 — Multiselect/date/currency/phone/password** [Partial, P1, S05, S07]: Verify control coverage and accessible keyboard/mobile across forms.
- **U13-010 — Drag-drop/progress/preview** [Partial, P1, S05, S07]: Verify actual local file selection/preview; evaluate common drop/progress primitive.
- **U13-011 — Wizard** [Partial, P1, S05, S07]: Verify each required multi-step workflow and shared navigation semantics.
- **U13-012 — Draft/autosave** [Partial, P1, S05, S07]: Define which forms can safely retain a draft and what never persists.
- **U13-013 — Duplicate** [Partial, P1, S05, S07]: Verify approved entity-specific duplicate workflows.
- **U13-016 — Save close/continue/new** [Partial, P1, S05, S07]: Review actual form mode needs and behavior.
- **U13-018 — Focus/keyboards** [Partial, P1, S05, S07]: Verify keyboard sequence and focus on validation failures.

### Global header (4 pending)
- **U02-003 — Notifications/count** [Partial, P1, S05, S06]: Verify count definition versus entire inbox and preference filters.
- **U02-009 — Context actions** [Partial, P1, S05, S06]: Determine contextual action coverage versus existing page actions.
- **U02-010 — Preferences** [Partial, P1, S05, S06]: Verify profile preferences discoverability.
- **U02-011 — Shortcut help** [Partial, P1, S05, S06]: Verify access from header palette; decide direct control.

### Global search (3 pending)
- **U03-013 — Activities** [Partial, P1, S06]: Verify which ordinary activity kinds are intentionally searchable.
- **U03-015 — Settings** [Partial, P1, S06]: Confirm navigation versus settings-content search requirements.
- **U03-019 — Recent/suggested** [Partial, P1, S06]: Verify recents/favorites behavior and decide suggestion scope.

### Import/export (5 pending)
- **U10-009 — Progress** [Partial, P1, S18]: Verify actual import progress and failure recovery.
- **U10-011 — Excel/PDF/print** [Partial, P1, S18]: Verify approved per-entity PDF/Excel/print scope.
- **U10-012 — Selected/filtered/visible columns** [Partial, P1, S18]: Verify actual shown/selected filters and desired entity coverage.
- **U10-013 — Jobs/history** [Partial, P1, S18]: Verify import job persistence and scope remaining export history.
- **U10-014 — Permission and audit parity** [Partial, P1, S18]: Verify approved ordinary import/export audit events and signed-in role coverage.

### Integrations (7 pending)
- **26-004 — Directory** [Partial, P1, S32]: Unified customer integrations directory not established.
- **26-005 — Connection/config/status/testing** [Partial, P1, S32]: End-to-end provider test/status and sandbox setup deferred.
- **26-006 — Email** [Partial, P1, S32]: Customer email setup and sandbox delivery acceptance not run.
- **26-007 — API** [Partial, P1, S32]: Confirm general integration scope and local acceptance; avoid live provider calls.
- **26-009 — Failures/retry/history** [Partial, P1, S32]: Customer retry workflow and sandbox delivery evidence not complete.
- **26-010 — Credential expiry** [Not evidenced, P1, S32]: Define and implement safe credential-status metadata if required.
- **26-011 — Disconnect** [Partial, P1, S32]: Verify ordinary local disconnection lifecycle; provider-specific revocation deferred.

### Leads (1 pending)
- **07-030 — Meta/website capture** [Partial, P1, S17, S18, S20]: Partial: real or sandbox authorized Meta lead capture and provider handoff remain deferred; actual website capture verified locally.

### License architecture (10 pending)
- **A03-002 — Lite** [Partial, P0, S03]: Verify enabled fictional Lite fixture, approved terms and enrollment before commercial rollout.
- **A03-003 — Free billing-only** [Partial, P0, S03]: Verify approved fictional restricted billing journey; no price hardcoding or rollout.
- **A03-006 — Allocation/reassignment** [Partial, P0, S03]: Verify end-to-end fictional class allocation/reassignment and contracted quantity retention.
- **A03-007 — Upgrade/downgrade** [Partial, P0, S03]: Verify approved synthetic upgrade/downgrade conditions and history.
- **A03-009 — Remove at renewal** [Partial, P0, S03]: Exact scheduled removal at renewal and seat continuity need direct evidence.
- **A03-010 — History** [Partial, P0, S03]: Complete immutable license assignment and commercial history evidence pending.
- **A03-011 — Proration** [Not evidenced, P0, S03]: Define approved commercial terms first; verify sample calculations without billing real accounts.
- **A03-012 — Warnings** [Partial, P0, S03]: Verify signed-in warnings for all classes and implement/verify expiry warning workflow.
- **A03-013 — Limits/expiration** [Partial, P0, S03]: Verify actual expiration and limit state on normal isolated fixture.
- **A03-014 — Concurrency** [Partial, P0, S03]: Full signed-in synthetic workflow with concurrent seat reservations not verified.

### Marketing/lead capture (4 pending)
- **17-003 — Meta capture endpoint** [Partial, P1, S18, S29]: Verify provider sandbox only with separate authorization.
- **17-006 — Campaign CRUD/owner/budget/period/status** [Partial, P1, S18, S29]: Partial: controlled owner reassign/selection and archive/delete lifecycle with backend guard and history, restricted license and marketing-specific role matrix remain. No live provider operations.
- **17-016 — Retry** [Partial, P1, S18, S29]: Verify authorized local retry semantics, defer provider calls.
- **17-017 — Marketing reports** [Partial, P1, S18, S29]: Confirm required marketing report dimensions.

### Multi-workspace (4 pending)
- **A02-004 — Logo/name/role** [Partial, P0, S02, S04]: Actual local Storage logo rendering/fallback, Arabic and different roles remain.
- **A02-008 — Independent permissions/license/prefs** [Partial, P0, S02, S04]: Full combined signed-in role/license/preference independence acceptance pending.
- **A02-009 — Clear prior data** [Partial, P0, S02, S04]: Repeat for Arabic, additional role scopes and explicit session reload.
- **A02-010 — Tenant cache** [Partial, P0, S02, S04]: Verify RTL, explicit reload and additional role/license contexts.

### My approvals (3 pending)
- **E03-002 — Pending/submitted/approved/rejected/changes** [Partial, P1, S28]: Verify status-specific filter and pagination.
- **E03-004 — Discount/workflow approvals** [Partial, P1, S28]: Confirm broader workflow approval scope.
- **E03-005 — Reminders/detail/decision** [Partial, P1, S28]: Verify ordinary decision and reminder.

### My performance (5 pending)
- **E04-003 — Leads assigned/qualified/converted** [Partial, P1, S34]: Verify or add qualified and converted measures.
- **E04-004 — Deals active/won/lost** [Partial, P1, S34]: Verify or add active/lost metrics.
- **E04-007 — Tasks completed/overdue** [Partial, P1, S34]: Verify overdue metric and time window.
- **E04-008 — Follow-up** [Partial, P1, S34]: Verify signed-in EN/AR personal performance card. Current field_permissions entity constraint excludes activities; activity field configuration and complete record/field policy acceptance remain separate unverified work.
- **E04-009 — Monthly/trends/improvement** [Partial, P1, S34]: Verify trend and improvement definition.

### My tasks (4 pending)
- **E02-005 — Detail/comments/files** [Partial, P1, S26]: Signed-in detail, comments and files workflow
- **E02-006 — Checklist/subtask** [Partial, P1, S26]: Verify checklist and define subtask flow if separate.
- **E02-008 — Completion/reminders** [Partial, P1, S26]: Verify ordinary completion and dummy reminder scheduling without external delivery.
- **E02-009 — Filters/list/calendar/Kanban** [Partial, P1, S26]: Verify list/calendar and implement Kanban if required.

### Notes/comments (6 pending)
- **U16-003 — Comments/reply** [Partial, P1, S27]: Verify comment/reply workflow.
- **U16-004 — Mentions** [Not evidenced, P1, S27]: Define mentions UX.
- **U16-005 — Attachments** [Partial, P1, S27]: Verify note/comment attachment support.
- **U16-006 — Notifications** [Partial, P1, S27]: Verify notifications for ordinary collaborative events.
- **U16-007 — History** [Partial, P1, S27]: Verify author and edit history.
- **U16-008 — Access-controlled mentions** [Not evidenced, P1, S27]: Define mention behavior and verify authorized recipients.

### Notifications (4 pending)
- **27-003 — Header count** [Partial, P1, S28]: Verify header count matches signed-in inbox.
- **27-004 — Assignments/tasks/meeting/approval/quote/deal/invitation/subscription/usage/security/announcement categories** [Partial, P1, S28]: Reconcile each category and its real event trigger.
- **27-006 — Preferences/history** [Partial, P1, S28]: Verify preference settings and user-visible history.
- **27-008 — Email** [Partial, P1, S28]: Verify provider in isolated approved sandbox.

### Organization profile (4 pending)
- **02-002 — Branding** [Partial, P1, S10]: Review exact branding options and verify display across workspace.
- **02-006 — Company configuration** [Partial, P1, S10]: Verify ordinary configuration persistence and cross-screen effects.
- **02-025 — Date/time/number/currency format** [Partial, P1, S10]: Verify current date format behavior and determine remaining format options.
- **02-026 — Owner/contact** [Partial, P1, S10]: Verify actual owner display/transfer and contact refresh with fictional accounts.

### Organization settings (3 pending)
- **29-007 — Business hours** [Partial, P1, S10, S31, S36]: Verify operating days/hours and holidays.
- **29-011 — Quotation numbering/templates/approval** [Partial, P1, S10, S31, S36]: Verify numbering settings and document template requirements.
- **29-013 — Integrations/notification/security** [Partial, P1, S10, S31, S36]: Verify links and configuration lifecycle.

### Personal preferences (5 pending)
- **30-006 — Photo/contact/job/team/branch/manager** [Partial, P1, S36]: Verify photo route on local storage and determine read-only job fields.
- **30-008 — Active sessions** [Partial, P1, S36]: Verify actual signed-in session management; clarify active device list scope.
- **30-009 — Timezone/date/number** [Partial, P1, S36]: Confirm intended personal date/number format preferences.
- **30-010 — Sidebar/dashboard/table/notification prefs** [Partial, P1, S36]: Verify persistence scope and any consolidated settings requirement.
- **30-011 — Shortcuts/recent/favorites/tour/reset** [Partial, P1, S36]: Verify these workflows and decide whether a full reset is needed.

### Personal workspace (4 pending)
- **U19-004 — Accent/text size/density** [Partial, P1, S36]: Confirm remaining approved appearance options and cross-device scope.
- **U19-007 — Timezone/date/time/number** [Partial, P1, S36]: Clarify personal format fields and actual locale/timezone behavior.
- **U19-008 — Notifications** [Partial, P1, S36]: Verify customer preferences and deferred provider behavior.
- **U19-010 — Tour/restart/reset/sync** [Partial, P1, S36]: Verify tour completion/reopen and individual preference reset.

### Pipelines (7 pending)
- **11-005 — Multiple/default/industry pipelines** [Partial, P1, S22]: Verify industry-specific creation/templates.
- **11-006 — Create/edit/archive** [Partial, P1, S22]: Implement proper pipeline lifecycle.
- **11-007 — Stage CRUD/order/colors** [Partial, P1, S22]: Confirm stage color requirements and verify order after edit.
- **11-009 — Stage permission** [Partial, P1, S22]: Define stage-specific permissions separately.
- **11-010 — Pipeline value** [Partial, P1, S22]: Verify full-range currency-specific report totals.
- **11-012 — Conversion** [Partial, P1, S22]: Verify denominator and transition period.
- **11-016 — Pipeline targets** [Partial, P2, S22]: Confirm target level and add if required.

### Quotations (4 pending)
- **13-013 — Revisions** [Partial, P1, S24]: Actual complete revision workflow and independent approval
- **13-018 — Templates** [Partial, P1, S24]: Verify terms picker and define full visual template scope.
- **13-028 — Email delivery** [Partial, P1, S24]: Verify provider sandbox only when authorized.
- **13-029 — Retry-safe external send** [Partial, P1, S24]: Verify dedicated provider sandbox reconciliation later.

### Record details (8 pending)
- **U14-005 — ID/avatar/owner** [Partial, P1, S17, S19, S21, S24]: Verify read-only identifier/owner/avatar presentation where appropriate.
- **U14-007 — KPIs/tabs** [Partial, P1, S17, S19, S21, S24]: Confirm meaningful entity-specific KPIs and tabs.
- **U14-008 — Quick/inline edit** [Partial, P1, S17, S19, S21, S24]: Verify approved inline fields and stale-save behavior.
- **U14-009 — Audit/comments/mentions** [Partial, P1, S17, S19, S21, S24]: Verify related audit display and needed mentions behavior.
- **U14-010 — Created/updated by/date** [Partial, P1, S17, S19, S21, S24]: Verify historical actor/time metadata coverage and absence handling.
- **U14-012 — Prev/next** [Partial, P1, S17, S19, S21, S24]: Full detail page previous/next context, additional modules and restricted directory views; preserve filters and recheck current permission. Drawer navigation alone is not full completion.
- **U14-013 — Drawer** [Partial, P1, S17, S19, S21, S24]: Verify additional Companies, Deals, Products and restricted directory views, quotation-specific needs, hidden column/permission changes, and full detail drawer semantics.
- **U14-014 — Archive/restore** [Partial, P1, S17, S19, S21, S24]: Verify relevant entity lifecycle behavior, linked history and distinct archived state.

### Reports and analytics (7 pending)
- **18-006 — Lead/source/customer/company/sales/deal/pipeline/revenue/conversion/won/lost/product/quotation/activity/employee/team/department/branch/marketing reports** [Partial, P1, S33]: Identify missing employee/branch/product/marketing coverage and complete.
- **18-009 — Comparisons** [Partial, P1, S33]: Verify report period comparison UI.
- **18-010 — Drilldown** [Partial, P1, S33]: Verify actionable drill-down per report.
- **18-011 — Excel/PDF** [Partial, P1, S33]: Confirm report export formats and implement.
- **18-012 — Custom builder** [Partial, P2, S33]: Complete supported datasets, signed-in results, saved definitions
- **18-013 — Scheduled reports** [Partial, P2, S33]: Verify isolated scheduled run and delivery when authorized.
- **18-014 — Sharing** [Partial, P2, S33]: Verify explicit sharing with intended audience.

### Roles and permissions (5 pending)
- **06-013 — Financial/cost/discount/customer/internal notes** [Partial, P0, S13, S14]: All requested sensitive field categories and actions must be reconciled with specification.
- **06-018 — Last admin protection** [Partial, P0, S13, S14]: Verify normal last-admin protection in isolated fictional workspace.
- **06-019 — License compatibility** [Partial, P0, S13, S14]: Verify approved class and role combinations on fictional users.
- **06-020 — Department/branch scope** [Not evidenced, P0, S13, S14]: Requires agreed authorization design before implementing.
- **06-021 — Conflict explanation** [Partial, P0, S13, S14]: Full conflict explanation matrix and localized UI coverage pending.

### Saved views (4 pending)
- **U07-002 — Personal CRM/team/org views** [Partial, P1, S07]: Verify intended team and organization shared views.
- **U07-004 — Pin/favorite/default** [Partial, P1, S07]: Verify or implement named-view favorites/default selection.
- **U07-005 — Visibility** [Partial, P1, S07]: Verify approved sharing/visibility model.
- **U07-006 — Columns/filters/sort/group/density** [Partial, P1, S07]: Verify combined saved-view configuration and group coverage.

### Security (9 pending)
- **24-002 — Session access gates** [Partial, P1, S15]: Verify normal session state and authorized destinations on isolated local Auth.
- **24-006 — MFA policy/status** [Partial, P0, S15]: Organization policy configuration and all enrollment states need evidence.
- **24-007 — Active sessions/revoke** [Partial, P0, S15]: Actual device/active-session listing and per-session revocation not established.
- **24-008 — Login history** [Partial, P0, S15]: Dedicated login event history and user-visible filtering not established.
- **24-010 — Notifications** [Partial, P0, S15]: Dedicated security notification workflow and complete delivery behavior not established.
- **24-011 — Access review** [Partial, P0, S15]: Formal recurring access review/sign-off workflow not established.
- **24-013 — Sensitive confirmation** [Partial, P0, S15]: Complete sensitive-action confirmation inventory and signed-in acceptance pending.
- **24-014 — Security policy/activity** [Partial, P0, S15]: Dedicated organizational security policy editing/history not established.
- **24-015 — Suspicious access indicators** [Not evidenced, P0, S15]: Specify defensible alert sources before implementation.

### Subscription billing (5 pending)
- **23-005 — Billing contact/address** [Partial, P1, S35]: Confirm separate billing contact/address handling.
- **23-006 — Instructions** [Partial, P1, S35]: Confirm approved payment instructions without inventing account details.
- **23-009 — Reminders** [Partial, P1, S35]: Actual signed-in Billing-only fixture, broader role tests, persistent reminder lifecycle/authorized provider delivery and commercial schedule decisions remain pending.
- **23-010 — Support** [Partial, P1, S35]: Restricted Billing-only authorized support workflow and broader role acceptance; no operational CRM access expansion.
- **23-011 — History** [Partial, P1, S35]: Confirm complete billing history and pagination.

### Subscription/licenses (4 pending)
- **22-006 — Package comparison/change request** [Partial, P0, S03, S35]: Billing-only and delegated authorized admin inquiry capability/acceptance remains; commercial runtime stays gated.
- **22-007 — Add-ons** [Not evidenced, P0, S03, S35]: Locate or define approved add-on catalog and request flow.
- **22-010 — Full/Lite/Billing license pools** [Partial, P0, S03, S35]: Verify actual signed-in role pools and separately approved commercial activation.
- **22-012 — Reallocation** [Partial, P0, S03, S35]: Verify normal approved reassignment and history in signed-in synthetic app.

### Support/help (3 pending)
- **28-006 — Feedback** [Partial, P1, S36]: Define and verify dedicated feedback submission and history if this is separate from support.
- **28-009 — FAQ** [Partial, P2, S36]: Add or verify approved FAQ content.
- **28-011 — Integration/module/troubleshooting guides** [Partial, P2, S36]: Verify approved integration and troubleshooting guide content.

### Table actions (7 pending)
- **U08-002 — Bulk assign/status** [Partial, P1, S07]: Verify supported bulk assignment/status per approved directory.
- **U08-004 — All matching/count/clear** [Partial, P1, S07]: Verify exact all-matching count/clear if required.
- **U08-005 — Bulk edit/tag/archive/export/delete** [Partial, P1, S07]: Verify each approved entity action.
- **U08-006 — Confirmation/progress/partial failures** [Partial, P1, S07]: Verify normal partial result summaries per module.
- **U08-007 — Preview/drawer/detail** [Partial, P1, S07]: Verify intended preview and optional drawer.
- **U08-008 — Copy ID/link** [Partial, P1, S07]: Verify ordinary link and ID copy where approved.
- **U08-009 — Duplicate/inline edit** [Not evidenced, P1, S07]: Locate or implement approved duplicate/inline edit workflows.

### Targets/performance (4 pending)
- **19-003 — Performance trends** [Partial, P1, S34]: Define trend grain and verify.
- **19-004 — Organization/annual/quarter/month/team/employee targets** [Partial, P2, S34]: Verify each scope/period setup.
- **19-005 — Allocation** [Partial, P2, S34]: Verify allocation and totals.
- **19-006 — Revenue/lead/deal goals** [Partial, P2, S34]: Confirm supported metric types.

### Tasks/activities (2 pending)
- **14-015 — Attachments** [Partial, P1, S26]: Limited Lite assigned-task attachment support and signed-in acceptance across other allowed role and license permutations still pending; provider/hosted review deferred.
- **14-016 — Reminders** [Partial, P1, S26]: Verify due reminders and notification preferences.

### Teams and departments (2 pending)
- **04-011 — Round robin** [Partial, P1, S12]: Verify explicit team/department membership selection and scoped allocation/rotation; no blanket org-wide expansion.
- **04-015 — Department record scope** [Not evidenced, P2, S12]: Keep department scope inactive unless separately designed and accepted.

### Universal table (4 pending)
- **U05-007 — Resize/auto/min/max** [Partial, P1, S07]: Verify resizing, automatic width and constraints.
- **U05-008 — Freeze/sticky header/action** [Partial, P1, S07]: Verify sticky header and action cell behavior.
- **U05-011 — Default sort/layout** [Partial, P1, S07]: Verify combined default sort/layout for each supported entity.
- **U05-012 — Role/org defaults** [Partial, P1, S07]: Verify ordinary authorized configuration on supported entities and coverage elsewhere.

### View types (2 pending)
- **U09-004 — Card/grid** [Partial, P1, S07, S22, S26]: Verify approved card/grid view switches.
- **U09-005 — Timeline** [Partial, P1, S07, S22, S26]: Verify timeline and approved standalone views.

### Widget library (5 pending)
- **U12-006 — Revenue/target/progress** [Partial, P1, S08, S33]: Verify dashboard target progress and exact currency.
- **U12-007 — Line/stacked/donut/funnel/conversion/comparison** [Partial, P1, S08, S33]: Verify each approved chart type or defer explicitly.
- **U12-009 — Approval** [Partial, P1, S08, S33]: Verify individual approval queue.
- **U12-011 — Pipeline/usage/notifications** [Partial, P1, S08, S33]: Verify dedicated usage/notification widgets.
- **U12-012 — Widget title/metric/chart/date/comparison/employee/team/department/target/refresh/threshold/legend/label/drilldown/expand/export/reset** [Partial, P1, S08, S33]: Verify approved per-widget configuration.
