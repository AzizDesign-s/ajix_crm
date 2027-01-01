# 20 — Feature Completion Report

Status definitions:
- **Fully Implemented** — works end to end with only Supabase configured.
- **Implemented — External Configuration Required** — code complete, but needs a third-party account or secret.
- **Partially Implemented** — usable, with gaps listed.
- **Not Implemented**.

"Verified" names the kind of evidence:
- **DB** — automated test on real PostgreSQL
- **Unit** — Vitest unit test
- **E2E** — Playwright test
- **Build** — compiles, type-checks and renders, but is not exercised automatically against a live Supabase

## Customer workspace modules

| Module | Status | Verified | Notes |
| --- | --- | --- | --- |
| Dashboard | Fully Implemented | DB (scoping), Build | KPIs, charts, date range, scoped by permission |
| Team Management | Fully Implemented | DB (seats, last admin) | Invites are emailed only with Resend; otherwise the link is shown on screen |
| Roles & Permissions | Fully Implemented | DB (delegation, escalation) | Field rules are enforced in the app layer |
| Organization Settings | Fully Implemented | Build | General, logo, tax, quotation settings, modules, pipelines, lead config, custom fields, subscription, support access, audit, export |
| Leads | Fully Implemented | DB, Unit | List, board, detail, timeline, import, duplicates, conversion |
| Contacts | Fully Implemented | DB | |
| Companies | Fully Implemented | DB | |
| Deals | Fully Implemented | DB (stage rules) | |
| Sales Pipeline | Fully Implemented | DB | Drag and drop with keyboard support, required fields, lost reason |
| Products & Services | Fully Implemented | Build | |
| Quotations | Fully Implemented | DB (approval, immutability), Unit (totals) | PDF EN/AR verified visually. Email delivery needs Resend |
| Activities & Tasks | Fully Implemented | Build | Recurrence, overdue notifications via cron |
| Calendar | Fully Implemented | Build | Month, week, day and agenda views of activities |
| Communication | Implemented — External Configuration Required | Build | Resend for sending. Templates and email log work without it. WhatsApp is a link only |
| Reports & Analytics | Fully Implemented | DB (scoping) | 10 reports, CSV export, saved views |
| Marketing & Lead Capture | Web forms: Fully Implemented (needs the service role key). Meta: Implemented — External Configuration Required | DB, Unit | Campaigns, import history, webhook log |
| Workflow Automation | Fully Implemented | DB (loop guard) | "Send email" action needs Resend |
| Advanced Customization | Fully Implemented | Build | Custom fields on leads, contacts, companies, deals, products; tags |

## Super Admin portal

| Area | Status | Verified |
| --- | --- | --- |
| Dashboard | Fully Implemented | Build |
| Organizations (list, wizard, detail, status, purge) | Fully Implemented | DB (suspension, provisioning via seed) |
| Subscriptions | Fully Implemented | DB (expired, downgrade) |
| Packages and versions | Fully Implemented | DB (immutability guard) |
| Modules registry and entitlements | Fully Implemented | DB |
| Billing (invoices, payments, credits, PDF) | Fully Implemented (manual; **no payment gateway**) | Build, Unit (totals) |
| Platform Users and invitations | Fully Implemented | DB (MFA AAL2) |
| Platform Roles | Partially Implemented — read-only view; roles are defined in migrations | Build |
| Support Desk and support access | Fully Implemented | DB (grant scope and expiry) |
| Analytics and CSV export | Fully Implemented | Build |
| Integrations (webhooks, jobs, retry) | Fully Implemented | Build |
| Announcements | Fully Implemented — the latest published, in-window announcement for the organization (or global) is shown as a banner in the customer workspace | Build |
| Audit Log | Fully Implemented | DB (append-only) |
| Platform Settings and feature flags | Partially Implemented — all settings and flags are stored, editable and audited, but only the `identity` setting (invoice PDF issuer) is read by the application; the other settings and the feature flags **do not change behaviour yet** | Build |

## Core workflows

| # | Workflow | Status |
| --- | --- | --- |
| 01 | Customer acquisition | Partially Implemented — captured in the provisioning wizard; no separate AJIX sales pipeline |
| 02 | Organization provisioning | Fully Implemented |
| 03 | Customer onboarding | Fully Implemented (email needs Resend) |
| 04 | Manual lead creation | Fully Implemented |
| 05 | Meta lead capture | Implemented — External Configuration Required |
| 06 | Website lead capture | Fully Implemented (service role key) |
| 07 | Excel and CSV import | Fully Implemented |
| 08 | Duplicate review | Fully Implemented |
| 09 | Lead qualification | Fully Implemented |
| 10 | Lead conversion | Fully Implemented |
| 11 | Deal progression | Fully Implemented |
| 12 | Quotation preparation | Fully Implemented |
| 13 | Quotation approval | Fully Implemented |
| 14 | Quotation delivery | Implemented — External Configuration Required (email). PDF download works without it |
| 15 | Quotation revision | Fully Implemented |
| 16 | Deal closure | Fully Implemented |
| 17 | Subscription lifecycle | Fully Implemented (time-based steps need the cron job) |
| 18 | Upgrade and downgrade | Fully Implemented |
| 19 | Temporary support access | Fully Implemented |
| 20 | Organization offboarding | Fully Implemented |

## Cross-cutting

| Item | Status |
| --- | --- |
| English / Arabic with RTL | Fully Implemented (953 keys in parity). E2E checks RTL |
| Light / dark theme | Fully Implemented |
| Responsive / mobile layout | Fully Implemented. E2E on Pixel 7 viewport (public pages) |
| MFA (TOTP) | Fully Implemented (required for platform staff) |
| Inbound email sync | **Not Implemented** (by design; not claimed) |
| WhatsApp Business API | **Not Implemented** (wa.me links only) |
| AI assistant / chatbot | **Not Implemented** (by design) |
| Payment gateway | **Not Implemented** (manual billing) |
| Upload malware scanning | **Not Implemented** |

## Honest caveat on verification

The application was not run end to end against a live Supabase project in the build environment: no Supabase instance or internet access to one was available.

What *was* verified:
- the database layer on real PostgreSQL 16 with a Supabase stub
- the TypeScript layer (typecheck, lint, unit tests, production build)
- public pages in a real browser

Supabase-API query shapes (for example embedded relations in `.select()`) are type-checked, but were not executed against PostgREST. See [18-QA-REPORT.md](18-QA-REPORT.md).

## 2026-12-22 organization-upgrade (local development checkpoint)
See [Organization Upgrade Checkpoint](ORGANIZATION-UPGRADE-CHECKPOINT.md) for actual coverage, verification, and unresolved work. The broad roadmap is not fully implemented. Hosted migrations and signed-in acceptance have not run.
## 2026-12-26 organization-upgrade update (local QA only)

Signed-in English desktop and Arabic mobile acceptance has now run for team/department round-robin (04-011), invitation resend (03-022) and the invited-employee journey (A01-004, A01-005, A01-013, W-003) and the password lifecycle (A01-002, A01-003, A01-019, 24-009, 30-002). Results, limits and remaining gaps are in the [checkpoint](ORGANIZATION-UPGRADE-CHECKPOINT.md). Most features still have no signed-in acceptance, and migrations 13020 and 13030 have not been applied to the hosted development database.

### Build batches 1 and 2 (26 December, automated checks only)

Added: employee account support, own sessions and sign-in history, My Day overview, personal performance details, approval status filters, pipeline lifecycle and templates, mentions, replies, edit history, and audit before/after, filters and CSV export. Migrations 13040 to 13130 are applied to local QA only, not to the hosted development database.

Passed: 838 unit tests, 53 QA-pinned database tests, 114 tests on a fresh migration rehearsal, types, lint, translations and a production build. Of 159 opt-in database test files that are normally skipped, 137 passed and 22 failed; the same 22 fail without these migrations and still need repair. No signed-in browser testing has been done for these batches, and reset email delivery is untested. Ledger 633 implemented of 882 (71.8%), 249 gaps (234 Partial, 15 Not evidenced).

### Build batch 3 (26 December, automated checks only)

Added: security notices, access reviews, approval reminders and deadlines, personal notice choices, an integrations page with recorded access expiry, a task board, and workflow copies and templates. Migrations 13140 to 13160 are applied to local QA only, not to the hosted development database.

Passed: 843 unit tests, 58 QA-pinned database tests, 119 tests on a fresh migration rehearsal, types, lint, translations and a production build. One batch 3 database test first failed on the fresh database because its setup assumed two-factor tables; the test was corrected and passed. The 22 known failing opt-in test files are unchanged. No signed-in browser testing has been done, and the reminders have been run only by database tests, not by the scheduled worker.

Ledger: 643 implemented of 882 (72.9%), 239 gaps (225 Partial, 14 Not evidenced).

### Build batch 4 (26 December, automated checks only)

Added: pipeline value and stage conversion, activity comments in record timelines, billing contact and billing history, own work details, starred priority customers on My Day, storage by record type, and a feedback card. Migrations 13170 to 13190 are applied to local QA only, not to the hosted development database.

Passed: 847 unit tests, 62 QA-pinned database tests, 123 tests on a fresh migration rehearsal, types, lint, translations and a production build. The 22 known failing opt-in test files are unchanged. No signed-in browser testing has been done.

Ledger: 653 implemented of 882 (74.0%), 229 gaps (216 Partial, 13 Not evidenced).

### Build batch 5 (26 December, automated checks only)

Added: form drafts, character counts, save and keep editing, upload progress, a sidebar page filter, settings search, shortcut and preference links, created and updated details on records, text size and accent colour. No migration.

Passed: 855 unit tests, 62 QA-pinned database tests, 123 tests on a fresh database, types, lint, translations and a production build. The 22 known failing opt-in test files are unchanged. The new layouts, text sizes and accent colours have not been viewed in a browser yet.

Ledger: 663 implemented of 882 (75.2%), 219 gaps (206 Partial, 13 Not evidenced).

### Build batch 6 (26 December, automated checks only)

Added: default, pinned and shared list views; shared and default dashboard layouts; shared report settings; report comparison, links to records, Excel and PDF; lead, conversion, deal and revenue goals; target allocation. Migrations 13200 and 13210 are on the local QA database only.

Passed: 867 unit tests, 66 QA-pinned database tests, 127 tests on a fresh database, types, lint, translations and a production build. Not run: the opt-in database files that accept only 127.0.0.1:55439, because Windows has reserved that port; rerun them when it is free. The new screens and the look of the exported files have not been checked in a browser yet.

Ledger: 679 implemented of 882 (77.0%), 203 gaps (190 Partial, 13 Not evidenced).

### Build batch 7 (26 December, automated checks only)

Added: approval, unread notification and lead conversion widgets; selecting all matching records; bulk tags and bulk contact and company archive with skipped-record results; recently viewed and section order in the sidebar; personal date, time and number formats; a display preference reset. Migrations 13220 and 13230 are on the local QA database only.

Passed: 875 unit tests, 69 QA-pinned database tests, 130 tests on a fresh database, types, lint, translations and a production build. Not run: the opt-in database files that accept only 127.0.0.1:55439, because Windows still reserves that port (batches 6 and 7). The new screens have not been checked in a browser yet.

Ledger: 693 implemented of 882 (78.6%), 189 gaps (176 Partial, 13 Not evidenced).

### Build batch 8 (26 December, automated checks only)

Added: conditions, quick filters and team, department or branch filters on leads, contacts, companies, deals and products; CSV, Excel and PDF exports with visible columns; export history; live import progress; searchable pickers; duplicating a record; previous and next on record pages; files on notes; file history and audit; file, assignment, quotation, approval, conversion and automation events in the timeline. Migrations 13240, 13250 and 13260 are on the local QA database only.

An existing weakness was closed: the default table grant let an uploader change where a stored file record points through the API; signed-in people can now only add files and mark them deleted (13260).

Passed: 889 unit tests, 73 QA-pinned database tests, 134 tests on a fresh database, types, lint, translations and a production build. Not run: the opt-in database files that accept only 127.0.0.1:55439, because Windows still reserves that port (batches 6 to 8). The new screens have not been checked in a browser yet.

Ledger: 714 implemented of 882 (81.0%), 168 gaps (155 Partial, 13 Not evidenced).

### Build batch 9 (26 December, automated checks only)

Added: eight reports (revenue by month, customer value, companies by industry, product, campaign, department and branch performance, employee workload); scheduled in-app report reminders; saved views that keep conditions, unit, columns, density and grouping; grouping on list pages; column defaults for companies and products; dashboard panel titles, chart types, legends and second copies; quick edit; an identity strip with key figures, and section links on record pages. Migration 13270 is on the local QA database only.

An existing defect was fixed: people who can see all 17 dashboard panels could not save their layout to their account.

Report reminders are in-app notifications with a link. No report is emailed.

Passed: 898 unit tests, 78 QA-pinned database tests, 139 tests on a fresh database, types, lint, translations and a production build. Not run: the opt-in database files that accept only 127.0.0.1:55439 (batches 6 to 9), and a real scheduled worker run. The new screens have not been checked in a browser yet.

Ledger: 723 implemented of 882 (82.0%), 159 gaps (147 Partial, 12 Not evidenced).

### Build batch 10 (26 December, automated checks only)

Added: limiting a pipeline stage to chosen roles; an exact unread count in the header; page actions in the header; frequently asked questions, integration guides and troubleshooting; links from Settings to related pages; quotation number format; quotation document design. Migration 13280 is on the local QA database only.

Defects fixed: report reminder links added in batch 9 were dropped by the inbox and did not open the report; document numbers above 99999 were cut to five digits.

Passed: 907 unit tests, 82 QA-pinned database tests, 143 tests on a fresh database, types, lint, translations and a production build. Two document tests timed out while the build ran beside them and passed in a full rerun without it. Not run: the opt-in database files that accept only 127.0.0.1:55439 (batches 6 to 10). The new screens have not been checked in a browser yet.

Ledger: 732 implemented of 882 (83.0%), 150 gaps (138 Partial, 12 Not evidenced).

### Build batch 11 (26 December, automated checks only)

Added: a workspace two-factor policy with a start date and change history, enforced in the database; backup authenticators; a two-factor help request and administrator reset with an identity check; live explanations of role conflicts; creating subtasks on the task page; personal task reminders. Migrations 13290 and 13300 are on the local QA database only.

Defect fixed: a role that limits employee code or work phone could not be saved or copied.

Known limit: a sole administrator who loses their only authenticator, or a person who also uses another workspace, cannot be reset inside a workspace.

Passed: 915 unit tests, 89 QA-pinned database tests, 146 tests on a fresh database, types, lint, translations and a production build. Four of the new tests need real Auth tables and run only on the QA stack. Not run: the opt-in database files that accept only 127.0.0.1:55439 (batches 6 to 11). The new screens, a real authenticator enrollment and a scheduled reminder run have not been checked yet.

Ledger: 739 implemented of 882 (83.8%), 143 gaps (132 Partial, 11 Not evidenced).

### Build batch 12 (26 December, automated checks only)

Added: one shared section strip and breadcrumbs for second-level workspace pages; a timeline view and wider card views for directories; columns that fit their content; options to keep the first column and the row actions visible; stacked bars for lead sources and lead conversion. Migration 13310 is on the local QA database only.

Known limits: double-clicking a column edge now fits the column instead of resetting it (Delete resets). Column widths and frozen columns stay in the browser. Quotations have cards but no timeline.

Passed: 928 unit tests, 91 QA-pinned database tests, 148 tests on a fresh database, types, lint, translations and a production build. One unit and one database test timed out when six groups ran at once; both full groups passed on a rerun under lighter load. Not run: the opt-in database files that accept only 127.0.0.1:55439 (batches 6 to 12). None of these screens has been looked at in a browser yet, and column fitting and frozen columns can only be fully confirmed there.

Ledger: 746 implemented of 882 (84.6%), 136 gaps (125 Partial, 11 Not evidenced).

### Build batch 13 (26 December, automated checks only)

Added: separate settings for each dashboard chart panel (amount or count, period, person, team or department, target and warning level); definitions for every dashboard number and report; record layouts per record type and role, with section names, order, visibility, required fields, limits and show or require rules. Migration 13320 is on the local QA database only.

Known limits: hiding a field in a layout is for tidiness and is not access control. Layout rules are not applied to imports, website forms, bulk changes, the separate custom field editor on contacts and companies, or the short form for restricted roles. The leaderboard and number cards have no settings of their own, and panels have no comparison, refresh or export of their own.

Passed: 947 unit tests, 100 QA-pinned database tests, 157 tests on a fresh database, types, lint, translations and a production build. Not run: the opt-in database files that accept only 127.0.0.1:55439 (batches 6 to 13). None of these screens has been looked at in a browser yet.

Ledger: 750 implemented of 882 (85.0%), 132 gaps (122 Partial, 10 Not evidenced).

### Build batch 14 (27 December, automated checks only)

Added: workspace-wide date, time and number styles; search across calls, meetings and other activities; deal import from CSV or Excel; a full workspace export for organization administrators. Migration 13330 is on the local QA database only.

Fixed: the duplicate check in every import compared against only the first 1,000 existing records. It now reads up to 50,000. The workspace date setting was stored but had no effect.

Known limits: deal imports go to open stages only, dates must be written as 2026-03-31, and custom fields are not imported. Record layout rules are not applied to imports. The full export holds up to 40,000 rows and leaves out deleted records, uploaded files, tags, internal quotation notes, emails, support tickets, settings, billing and the audit log.

Passed: 961 unit tests, 105 QA-pinned database tests, 162 tests on a fresh database, types, lint, translations and a production build. Not run: the opt-in database files that accept only 127.0.0.1:55439 (batches 6 to 14). None of these screens has been looked at in a browser yet, and no real file has been imported or exported through one.

Ledger: 754 implemented of 882 (85.5%), 128 gaps (118 Partial, 10 Not evidenced).

### Build batch 15 (27 December, automated checks only)

Added: optional dashboard panels for deals won by person, team, department and branch and for leads by campaign; a searchable panel library; a comparison with the period before, a refresh and an audited CSV download for chart panels; a preview drawer in the quotations list. Migrations 13340 and 13350 are on the local QA database only.

Fixed during the batch: the first version of the permitted panel list was about six times slower than before. Migration 13350 restores the old speed.

Known limits: a deal counts for its owner's current team, department or branch, not the one at the time of the sale. Amounts count only deals in the workspace currency. Groups after the first 49 are added together as Other. Comparison is offered only for panels with a period. Number cards and list panels have no settings of their own.

Passed: 972 unit tests, 109 QA-pinned database tests, 166 tests on fresh databases, types, lint, translations and a production build. Not run: the opt-in database files that accept only 127.0.0.1:55439 (batches 6 to 15). None of these screens has been looked at in a browser yet.

Ledger: 757 implemented of 882 (85.8%), 125 gaps (115 Partial, 10 Not evidenced).

### Build batch 16 (27 December, automated checks only)

Added: monthly sales targets by branch; a My Day list of activities assigned by someone else; notices for assigned work, meeting invitations, deals closed by someone else, accepted invitations and storage use; audit entries for settings, activities, imports and support tickets that people change directly; an account copy of display choices for use on another device.

Fixed during the batch: a key check in migration 13360 that PostgreSQL refused to run. Migration 13370 corrects it. Both migrations are on the local QA database only.

Known limits: assignments made earlier have no recorded time. Automations do not trigger the assignment notices, and their changes are in the automation history, not the audit log. Free text is listed as changed without its value. Display choices are saved and restored by hand. Branches have no pipelines of their own.

Passed: 977 unit tests, 114 QA-pinned database tests, 171 tests on fresh databases, types, lint, translations and a production build. Not run: the opt-in database files that accept only 127.0.0.1:55439 (batches 6 to 16). None of these screens has been looked at in a browser yet.

Ledger: 763 implemented of 882 (86.5%), 119 gaps (109 Partial, 10 Not evidenced).

### Build batch 17 (27 December, automated checks only)

Added: campaign owner change, archive, restore and guarded delete with recent changes; a starting pipeline for each branch; suggestions in the empty search box; warnings before a trial, grace period or subscription ends; platform announcements in the workspace inbox.

Known limits: a branch pipeline is a starting choice, not an access rule. End-date warnings and announcement notices are created by the scheduled job, which has been tested in the database but not run on a real schedule, and are in-app only. Announcements older than two days are not delivered to the inbox. Forms and connected pages that no person is signed in to are never blocked from saving a lead. Migration 13380 is on the local QA database only.

Passed: 983 unit tests, 118 QA-pinned database tests, 175 tests on fresh databases, types, lint, translations and a production build. Not run: the opt-in database files that accept only 127.0.0.1:55439 (batches 6 to 17). None of these screens has been looked at in a browser yet.

Ledger: 768 implemented of 882 (87.1%), 114 gaps (104 Partial, 10 Not evidenced).

### Build batch 18 (27 December, automated checks only)

Added: an employee sign-in list on the audit page; a marketing report by source, campaign, channel, tracked link or month with CSV; five more report builder datasets; title, row limit, card choice and reset for dashboard panels without a chart; dashboard download as Excel or PDF.

Known limits: sign-ins are kept for 180 days and people who also use another workspace are left out. The marketing report shows at most 100 groups, joins campaigns that share a name and adds up won value only in the workspace currency. Report builder dates are UTC days. A row limit shortens a list but never loads more. Migrations 13390 and 13400 are on the local QA database only.

Passed: 990 unit tests, 122 QA-pinned database tests, 179 tests on fresh databases, types, lint, translations and a production build; all 359 migration entries were rehearsed from zero. The first database run failed one new test: the marketing report could not run because of a name clash in its SQL. Migration 13400 fixes it and the test then passed on fresh and QA databases. Not run: the opt-in database files that accept only 127.0.0.1:55439 (batches 6 to 18). None of these screens has been looked at in a browser yet.

Ledger: 773 implemented of 882 (87.6%), 109 gaps (99 Partial, 10 Not evidenced).

### Build batch 19 (27 December, automated checks only)

Added: restore for deleted deals, products, activities and draft quotations; starting list views and dashboards for a role, a team or everyone; invited meetings in the personal calendar and in availability; in-app invoice reminders; 30-day automation usage; form rules on file imports; a confirmation for six actions that ran on one click. Also fixed from batch 18: saving a dashboard to the account failed when it used a row limit or left-out cards.

Known limits: a restored product stays inactive if it was inactive. Invoice reminders come from the scheduled job, which has not run on a real schedule, and are in-app only. Form rules on imports skip fields that a file cannot fill. Not built: files on tasks assigned to Lite users (14-015). Lite users see no task titles by design, so showing files needs an owner decision. Migration 13410 is on the local QA database only.

Passed: 996 unit tests, 128 QA-pinned database tests, 185 tests on fresh databases, types, lint, translations and a production build; all 360 migration entries were rehearsed from zero. One unit and one database test timed out while everything ran at once and passed when rerun alone. Not run: the opt-in database files that accept only 127.0.0.1:55439 (batches 6 to 19). None of these screens has been looked at in a browser yet.

Ledger: 780 implemented of 882 (88.4%), 102 gaps (92 Partial, 10 Not evidenced).

### Signed-in test phase, part 1 (27 December, local QA)

Every workspace and Super Admin page was opened as eight synthetic accounts (administrator, manager, two standard users, two other organizations, platform administrator), in English on desktop and Arabic on a phone, plus English on a phone for the workspace administrator and platform administrator. The last sweep of 1,118 page visits had no load error, crash, missing text or sideways scrolling. The four Falcon accounts were last swept in English on desktop before the final width and wording fixes, with no other problem.

Fixed: the task board, the Created by me task filter, call history and My Day priority customers failed to load because they read columns that signed-in users may not read (new migration 13420 adds two permitted read functions, local QA only); the lead, deal and task boards were drawn twice after loading because server and browser wrote short amounts differently; boards, deal pages and forms were a few pixels too wide on phones; drag instructions for screen readers were English only; the delete message for companies, contacts, deals and products said it could not be undone. Removed an unused tag action that could not work.

The page sweep checks that a page opens without errors, missing text or sideways scrolling. It does not prove that every feature on the page works. Clicked through with allowed and denied accounts: restore, invited meetings, starting dashboards, task board and filter, call history, starred customers, tag deletion, record creation, dashboard account saving, automation usage and import rules.

Passed: 996 unit tests, 187 tests on fresh databases, 130 QA-pinned database tests, types, lint, formatting, translations, a production build, and a rehearsal of all 361 migration entries from zero. Not run: the opt-in database files that accept only 127.0.0.1:55439.

Ledger: 780 implemented of 882 (88.4%): 101 partly tested signed in, 679 not run; 102 gaps.

### Signed-in test phase, part 2 (27 December, local QA)

Leads, contacts, companies, deals and pipelines were clicked through as Manager, Standard User and administrator, in English on desktop and Arabic on a phone, and each change was checked in the database.

Fixed: owner choices offered people the role cannot assign to, so saving failed (four forms and four bulk actions); reopening a deal always used the last open stage, which could be blocked by a required value; the deal page showed English stage names in Arabic; long product or file names made lead and deal pages wider than a phone screen, and the timeline on every record page; English names lost their beginning in Arabic product lines and file lists.

Owner decision: by default a Manager reads only products owned by the same team and a Standard User only own products, so the catalogue can look empty to them. The database applies the role as set; nothing was widened.

Not covered: lead import, custom fields, lead score rules, status and source settings, dragging cards with a pointer, and the figures in pipeline reports.

Passed: 998 unit tests (one timed out in the full run and passed alone), 187 tests on fresh databases, 130 QA-pinned database tests, types, lint, formatting, translations, a production build and a rehearsal of all 361 migration entries from zero. Part 1 journeys passed again. Not run: the opt-in database files that accept only 127.0.0.1:55439.

Ledger: 780 implemented of 882 (88.4%): 172 partly tested signed in, 608 not run; 102 gaps.

### Signed-in test phase, part 3 (27 December, local QA)

Products, quotations, approvals and tasks were clicked through as Standard User, Manager and administrator, in English on desktop and Arabic on a phone, and saved changes were checked in the database.

Fixed: catalogue prices in another currency were copied into quotations and deals with only the currency label changed; the task and meeting form started with the first person in the list as owner instead of the person creating it, and offered people the role cannot assign to.

Not covered: price lists, quotation design and terms templates, the discount approval rule, real email, timed reminders, meeting participants and My Day actions.

Passed: 1,000 unit tests, 130 QA-pinned database tests, types, lint, formatting, translations and a production build. No SQL changed, so the fresh-database run from part 2 was not repeated. Not run: the opt-in database files that accept only 127.0.0.1:55439.

Ledger: 780 implemented of 882 (88.4%): 247 partly tested signed in, 533 not run; 102 gaps.

### Signed-in test phase, part 4 (27 December, local QA)

Dashboard, dashboard builder, My Day, team, employees, departments, roles, calendar and meetings were clicked through as administrator, Manager, Standard User and custom roles, in English on desktop and Arabic on a phone, and saved changes were checked in the database.

Fixed, all in Arabic: confirmations, refusals and form errors written by the server appeared in English (238 fixed texts, translated in one place, with a test that fails if a new one has no Arabic); permission and field names were English in the role editor, comparison, preview and history; record types were English in Reassign records; Revoke and Void had the same label as Cancel.

Still English for Arabic users: rule messages raised by the database (about 460 texts). Found, not changed: a Standard User can open Add participants on their own meeting but the access rule offers them nobody, so only managers and administrators can invite colleagues.

Not covered: employee photo, branch assignment, team and department targets, sharing dashboard layouts, pointer dragging and real email.

Passed: 1,004 unit tests, 130 QA-pinned database tests, types, lint, formatting, translations (5,702 keys) and a production build; 13 pages without phone overflow; all part 2 and 3 journeys again (lead conversion in Arabic failed once because a parallel test had added a temporary pipeline, and passed when run alone). No SQL changed, so the fresh-database run was not repeated. Not run: the opt-in database files that accept only 127.0.0.1:55439.

Ledger: 780 implemented of 882 (88.4%): 334 partly tested signed in, 446 not run; 102 gaps.

### Signed-in test phase, part 5 (27 December, local QA)

Organization settings, branches, marketing, reports and targets were clicked through as administrator, Manager and Standard User, in English on desktop and Arabic on a phone, and saved changes were checked in the database. Settings were tested on two other synthetic organizations and put back.

Fixed: (1) the audit log could not be opened once an organization had about 4,400 entries, because the access rule was checked again for every row and passed the database's 8-second limit; migration 13430 checks it once per query, and nine sign-ins see exactly the same entries as before; (2) the quotation report chart labelled its slices with a count instead of the status; (3) reports, Excel and PDF showed stored codes such as follow_up; (4) on a phone the sales, pipeline, won/lost and team reports were wider than the screen, and in Arabic several target buttons could not be pressed; (5) English month names, categories, colours, field types, campaign channels and import statuses on Arabic pages.

Found, not changed: the same per-row access check is used by leads, contacts, companies, deals, activities and quotations. On a fresh database, counting 1,000 leads as an administrator took 2.9 seconds and 5,000 took 14.2 seconds, so lists with a total would fail at roughly 2,700 leads or more. This needs its own migration before real customer volumes. Rule messages raised by the database (about 460) are still English for Arabic users.

Opened only, so still counted as not run: import history, support access and integrations settings. Not covered: price lists, quotation templates, real websites and real email.

Passed: 1,007 unit tests, 130 QA-pinned database tests plus the new audit test, 188 database tests on a database built from scratch with all 362 migrations (263 opt-in tests skipped), types, lint, formatting and translations (5,725 keys); 36 pages without phone overflow after the fix. The production build was made before migration 13430, which changes no application code.

Ledger: 780 implemented of 882 (88.4%): 409 partly tested signed in, 371 not run; 102 gaps.

### List and report speed (27 December, local QA)

This resolves the per-row access check found in part 5.

Reading lists, reports and the dashboard no longer slows down with every record. The access rules checked each row separately (about 1.5 ms each), so a list with a total would have failed at a few thousand records. Migration 13440 keeps the plans of the shared checks and works out once per query what a person may read; migration 13450 does the same inside 63 read-only database functions.

Measured on a throwaway database as administrator: counting 5,000 leads fell from 14.2 s to 0.01 s (50,000 leads: 0.05 s; also under 0.1 s for a Manager and a Standard User). With 5,000 leads, activities and companies the dashboard fell from 7.6 s to 0.14 s and two reports from about 5 s to 0.02 s.

Access is unchanged: 21,824 list answers in 23 situations (scopes, hidden fields, support access, two-factor lockout, suspended and expired organizations, modules off, people in two organizations) were the same before and after; 60,264 direct comparisons of the old and new check had no difference; 1,296 function answers matched once row order was ignored. Rows with equal counts in a report may appear in a different order than before.

Passed: 190 database tests on a new database with all 364 migrations (263 opt-in tests skipped), 133 database tests on the QA copy, unit tests, types, lint, formatting and translations; the lead, customer, deal, quotation, task, dashboard, calendar, report, target, marketing and role journeys again in both layouts.

Remaining: the branch lead counts function still checks each lead (0.7 s with 5,000 leads). Of 190 read functions, 110 answered the timing sweep; the others need specific inputs and were not timed. Times on the hosted server were not measured. Migrations 13430, 13440 and 13450 are on the local QA copy only and need owner approval for hosted use.

### Signed-in test phase, part 6 (27 December, local QA)

Communication, automation and customization were clicked through in English on desktop and Arabic on a phone. Roles: administrator, Manager, Standard User, a custom role and people from other organizations. Saved changes were checked in the database.

Fixed: (1) saving or cancelling a workflow opened an address with the language twice, which does not exist; the same fault was on the Super Admin button that opens a new organization's onboarding (that button was not clicked signed in); a unit test now blocks this; (2) messages appeared over the save button at the bottom of forms and stayed while the pointer rested there, so messages now appear at the top on every screen; (3) the landing page setting saved but its confirmation vanished; (4) deleting a workflow also deletes its run history, and the confirmation now says so; (5) email template types and six reasons for not switching a workflow on were English for Arabic users; (6) the Communication page description spoke only about WhatsApp.

Not covered: real email (no provider on QA), assigned and status-change triggers, failed runs and retry review, 30-day expiry of a switched-on rule, and record layouts for the other four record types. About 450 database rule messages are still English for Arabic users.

Passed: 1,009 unit tests, types, lint, formatting and translations (5,739 keys); production build; the lead, directory, settings and task journeys again on the phone and directory, settings, task and deal journeys on desktop. No database change in this part, so the database suites were not run again.

Ledger: 780 implemented of 882 (88.4%): 435 partly tested signed in, 345 not run; 102 gaps.

### Signed-in test phase, part 7 (27 December, local QA)

Subscription, billing, security and audit were clicked through in English on desktop and Arabic on a phone. Roles: platform administrator, organization administrator, Manager, Standard User and people from other organizations. Saved changes were checked in the database.

Fixed: (1) five panels that need two-factor verification (transfer references, capacity and package inquiries, security policy, access review) said so without a way to do it and now link to verification; (2) 30 kinds of audit entry, such as billing requests, sales targets, files, access reviews and organization changes, belonged to no filter area; four areas were added and a unit test checks that every logged type has one; (3) invoice amounts on the subscription page were not formatted; (4) '1 outstanding invoices due'; (5) the list of signed-in sessions had no height limit; (6) at laptop width the page name in the header was cut to a few letters.

Not covered: Lite and Billing licenses, voided invoices, receipts for reconciled payments, storage near its limit, new two-factor enrollment, and signing out everywhere. Pending invitation seats (A03-005) were not run. A synthetic invoice number was used on local QA, so its next invoice number has moved on. About 450 database rule messages are still English for Arabic users.

Passed: 1,011 unit tests, types, lint, formatting and translations (5,743 keys); production build; the settings and customer-directory journeys again on desktop. No database change in this part, so the database suites were not run again.

Ledger: 780 implemented of 882 (88.4%): 475 partly tested signed in, 305 not run; 102 gaps.

### Signed-in test phase, part 8 (27 December, local QA)

Notifications, support, integrations and personal preferences were clicked through in English on desktop and Arabic on a phone. Roles: platform administrator, organization administrator, Manager, Standard User and people from other organizations. Saved changes were checked in the database.

Fixed: (1) support attachments were refused whenever the app was opened at an address other than the server's own name; the customer's online quotation answer used the same check; both now accept the address people open or the configured public address and still refuse other sites; (2) the person who opened a ticket was not told about a reply or that it was resolved; they now get a notice that opens the ticket (migration 13460); (3) customers saw 'Unknown author' on replies from support and now see 'AJIX support', without the staff name; (4) the workspace tour finished itself when moving to its last step; (5) on the Notifications page three settings panels pushed the inbox down; they are now in one closed 'Notification settings' section, and its note matches the unread count; (6) the header said 'Workspace' on Notifications and My profile; (7) dates beside names in Arabic tickets were split; (8) the message after a support reply repeated the button text, and '1 submissions received' was corrected.

Not covered: live Meta and real email, new two-factor enrollment, notices for most categories from real actions, attachment download, and Lite and Billing licenses. The customer answer route was checked for its address rule only, not with a real answer link. About 450 database rule messages are still English for Arabic users.

Passed: 1,013 unit tests, types, lint, formatting and translations (5,744 keys); production build; a fresh database with all 365 migrations and the database suite (191 passed; 263 are limited to their own named databases and were skipped); the quotation journeys again on desktop. Migration 13460 is applied to local QA only.

Ledger: 780 implemented of 882 (88.4%): 510 partly tested signed in, 270 not run; 102 gaps.

### Signed-in test phase, part 9 (27 December, local QA)

Search, quick commands, tables, filters, saved views, import and export were clicked through in English on desktop and Arabic on a phone. Roles: organization administrator, Standard User and a person from another organization. Saved changes were checked in the database.

Fixed: (1) a list containing a record from the last minute was rebuilt by the browser about half a second after opening, because 'x seconds ago' differed from the server's text, and a click at that moment was lost (4 of 12 quick clicks before, 0 of 20 after); lists, notifications, files and the timeline now use one shared time element; (2) a second filter chosen before the first had loaded replaced it; (3) a team, department or branch could not be applied alone; (4) saved views silently dropped the status, source, owner, pipeline, stage and category filters and now keep them, still refusing search text, chosen companies and hidden fields (migration 13470); (5) Enter in the search opened nothing until a result was highlighted, and Ctrl+K did not close it; (6) the import screen's field names and problems, and the downloadable problem report, were English for Arabic users; (7) reaching the limit of 20 exports an hour only said the export failed and now gives the reason; (8) sortable headings did not match the other headings, create commands were unclear, and two notes about saved views were out of date.

Not covered: screen readers, dragging column widths and cards with a pointer, department and branch filters, printing, files near the maximum size, and switching workspace from the commands. The import journey passed on desktop and phone before the last two edits (time text and the export limit message) and was not repeated after them, because the test person had reached the hourly export limit.

Passed: 1,019 unit tests, types, lint, formatting and translations (5,803 keys); production build; a fresh database with all 366 migrations. The database suite was run in four parallel parts on one database: two older tests expected the previous saved-view rule and were updated, and the tests that failed on lock conflicts between the parts passed when run one at a time. Migration 13470 is applied to local QA only.

Ledger: 780 implemented of 882 (88.4%): 602 partly tested signed in, 178 not run; 102 gaps.

### Signed-in test phase, part 10 (27 December, local QA)

The menu, header, dashboard panels, personal preferences and My Performance were clicked through in English on desktop and Arabic on a phone. Roles: organization administrator, Manager, Standard User, a two-permission role and a person with two workspaces. Saved changes were checked in the database.

Fixed: (1) closing the search, the phone menu or any dialog without its own button left keyboard users at the top of the page; focus now returns to the control that opened it; (2) with a larger personal text size the header pushed every desktop page sideways by up to 181 pixels; it now drops its labels sooner; (3) in a customized dashboard the contacts and companies cards were squeezed and their icons stuck out; (4) 'Manage favorites' and 'Recently viewed' were too faint on the dark menu; (5) the top dashboard cards touched each other; (6) wording: '1 sources', 'Only Person: …', and My Performance said it showed no targets although it does.

Not covered: screen readers, dragging the sidebar width and pinned pages with a pointer, a filled approval queue, the plan usage panel, sharing a layout with one role, and Arabic on a desktop-width menu. The header's page-actions menu is not shown on phones. The earlier dashboard, preferences, notification and search journeys were repeated on desktop only.

Passed: 1,021 unit tests, types, lint, formatting of project files and translations (5,803 keys); production build. No database change was made, so the database suite and fresh-database check were not repeated.

Ledger: 780 implemented of 882 (88.4%): 662 partly tested signed in, 118 not run; 102 gaps.

### Signed-in test phase, part 11 (27 December, local QA)

Forms, record pages, the timeline, notes, files and on-screen messages were clicked through in English on desktop and Arabic on a phone. Roles: organization administrator, Manager and Standard User, including people without access to the record. Saved changes were checked in the database.

Fixed: (1) forms could show technical text such as 'Too big: expected number to be <=100', and field and file messages stayed English on Arabic pages; (2) after 'Save and keep editing' the form still warned about unsaved changes; (3) the timeline showed internal codes and identifiers instead of status, stage and source names, and comments without their text; (4) a deleted file stayed in storage although the screen said it was permanently deleted (files deleted before this fix are still stored); (5) 'Try again' on a failed page repeated the same failure; it now reloads the page; (6) on a slow connection a tap on a menu link showed nothing, most visibly on phones; a loading bar now appears; (7) several delete questions did not say whether the item can be restored.

Not covered: screen readers, a physical phone, PDF preview, a successful automation run on the timeline, deleting a colleague's file, and notes and files on every record type.

Passed: 1,024 unit tests, types, lint, formatting of project files and translations (5,951 keys); production build. No database change was made, so the database suite and fresh-database check were not repeated. The leads, deals and quotations journeys were repeated on desktop before the loading bar was added.

Ledger: 780 implemented of 882 (88.4%): 735 partly tested signed in, 45 not run; 102 gaps.

### Signed-in test phase, part 12 (27 December, local QA)

Accounts and access, creating an organization, pipeline figures, quotation design and the remaining features were clicked through in English on desktop and Arabic on a phone. Roles: Super Admin, organization owner, administrator, Manager and Standard User, including deactivated people and people outside the workspace. Saved changes were checked in the database.

Fixed: (1) a deactivated person was told to check their email for an invitation and could not sign out; they now see that the account was deactivated, and both refusal pages offer Sign out; (2) the profile page said only you can see your photo, although colleagues can; the text is corrected; (3) exporting more than 5,000 audit events failed without a reason; the page now asks to narrow the filters; (4) the heading of a quotation PDF said Quotations; it now says Quotation in both languages.

Not covered: Manager and team totals in the pipeline figures, a company logo in the PDF, tags on companies (no control exists), an archived organization, a physical phone, and real email.

Passed: 1,025 unit tests, 192 database tests on a fresh database with all 366 migration files (263 tests that need their own disposable database were skipped here and run in CI), types, lint, formatting of project files and translations (5,953 keys); production build. No database change was made. Leads, deals, quotations, directory, marketing, team, security, settings, import, targets and custom fields were repeated.

Ledger: 780 implemented of 882 (88.4%): 780 partly tested signed in, 0 not run; 102 gaps.

### Interface redesign, first checkpoint (27 December, branch `ui-update`)

One shared design system and ten redesigned reference screens are ready for the owner's review. The other 123 pages use the shared parts but have not been redesigned. No feature status and no ledger entry changed: 780 of 882 implemented, 102 gaps. See `docs/ui-v3/`.

### Interface redesign, second round (28 December, branch `ui-update`)

Floating layout, gradients and motion are in the shared parts. No feature status and no ledger entry changed. Which sales problems are solved, partly solved or waiting is in `docs/ui-v3/25-CRM-PROBLEM-MAP.md`.

### Interface redesign, third round (28 December, branch `ui-update`)

Added: a guide that passes on each person's own notices and waiting work, a choice of four invoice designs, and figures that open their chart. No ledger entry changed: 780 of 882 implemented, 102 gaps. No database change was made.

### Interface redesign, page rollout groups 1 and 2 (28 December, branch `ui-update`)

Layout only: 31 of 134 pages reviewed, 102 pending. No feature was removed and no ledger entry changed: 780 of 882 implemented, 102 gaps. No database change was made.

### Interface redesign, page rollout group 3 (28 December, branch `ui-update`)

Layout, plus one fix to the timeline filter: 40 of 134 pages reviewed, 93 pending. No feature was removed and no ledger entry changed: 780 of 882 implemented, 102 gaps. No database change was made.

### Interface redesign, page rollout group 4 (28 December, branch `ui-update`)

Layout, plus one correction to charts in Arabic: 53 of 134 pages reviewed, 80 pending. No feature was removed and no ledger entry changed: 780 of 882 implemented, 102 gaps. No database change was made.

### Interface redesign, page rollout group 5 (29 December, branch `ui-update`)

Layout only: 61 of 134 pages reviewed, 72 pending. No feature was removed and no ledger entry changed: 780 of 882 implemented, 102 gaps. No database change was made.

### Interface redesign, page rollout group 6 (29 December, branch `ui-update`)

Layout only: 83 of 134 pages reviewed, 50 pending (platform administration, public and sign-in pages). No feature was removed and no ledger entry changed: 780 of 882 implemented, 102 gaps. No database change was made.

### Interface redesign, page rollout group 7 (29 December, branch `ui-update`)

Mostly layout: 115 of 134 pages reviewed, 18 pending (public and sign-in pages). One small addition: the subscription page counts requests waiting for an answer. No feature was removed and no ledger entry changed: 780 of 882 implemented, 102 gaps. No database change was made.

### Interface redesign, page rollout group 8 (29 December, branch `ui-update`)

Layout, plus sign-out buttons on the workspace pages. No page is pending redesign: 130 reviewed, 3 restricted workspace pages redesigned but not viewed with data, 1 gallery. No feature was removed and no ledger entry changed: 780 of 882 implemented, 102 gaps. No database change was made.

### Improvements from the QA report (30 December, branch `testing`)

46 usability points changed; see `docs/testing/QA-REPORT.md`. One permission changed with the owner's approval: the default manager and employee roles may read the whole product catalogue. One new migration, `20260101013480_qa_round_improvements.sql`, is applied only to the local test copy. No feature was removed and no ledger entry changed: 780 of 882 implemented, 102 gaps.

### Improvements from the third QA round (30 December, branch `testing`)

The 27 points of `docs/testing/QA-REPORT-ROUND-3.md` were worked on; its Result column says what was done. Open: invoices and payments for an organization's own customers (owner decision) and a real backup check before going live. No role or permission changed. One new migration, `20260101013490_qa_round_three.sql`, is applied only to the local test copy. No feature was removed and no ledger entry changed: 780 of 882 implemented, 102 gaps.

### Invoices for an organization's own customers (30 December, branch `testing`)

Built on the owner's decision (point OA4). Drafts, numbered invoices, part payments, removal with a reason, cancelling, overdue notices, four PDF designs in English and Arabic, and links from quotations, companies, contacts and deals. It uses the existing Quotations module and permissions; no role, package or price changed. Not included: online payment, emailing the invoice, credit notes, refunds and several invoices for one quotation. One new migration, `20260101013500_sales_invoices.sql`, is applied only to local databases. This is an addition outside the 882-row ledger, which did not change. Details: `docs/testing/CUSTOMER-INVOICES.md`.

### Improvements from the fourth QA round (30 December, branch `testing`)

The 35 points of `docs/testing/QA-REPORT-ROUND-4.md` were worked on; its Result column says what was done. Open: page speed on the real server. No role or permission changed. Two new migrations, `20260101013510_qa_round_four.sql` and `20260101013520_report_days_and_invoices.sql`, are applied only to the local test copies. Report days and months now follow the organization's time zone. No feature was removed and no ledger entry changed: 780 of 882 implemented, 102 gaps.

## Online development database (1 Jan 2027)

All 372 migrations are applied. Migration 20260101013530 adds the table permissions the application needs. Read access and organization separation were checked in the database; signing in through the browser was not tested there. Details are in the last entries of [the checkpoint](ORGANIZATION-UPGRADE-CHECKPOINT.md).
