# Organization Admin and Employee Workspace - acceptance runbook

This checklist is a release gate, not a statement that all features are implemented. The working branch is `organization-upgrade`; the original project folder is the eventual canonical checkout. Use ORGANIZATION-UPGRADE-REVIEW.md and ORGANIZATION-UPGRADE-CHECKPOINT.md for actual verified results and current gaps.

## Gate 1 - isolated source and database

- Verify the exact worktree, branch and source manifest. Do not stage, commit, push, deploy or stop the user's preview as part of local QA.
- Run unit tests, strict TypeScript, lint, Prettier, locale key parity, migration runner safety tests, production build and desktop/mobile browser checks. Validate supported Node and npm versions using the repository's manifest.
- Replay the exact migration file set into a new uniquely named disposable database using the verified loopback target and its exact local PostgreSQL data directory. Use the non-destructive rehearsal script; never reset an existing project. Confirm zero pending migrations and run all standard integration tests plus the relevant opt-in suites against isolated fictional fixtures. Record passed, failed and skipped counts separately.
- The stub authentication claims used by local PostgreSQL tests verify database rules but do not verify real Supabase login, session changes, storage transport or provider delivery. Public browser tests do not prove signed-in screens.

## Gate 2 - actual development project (separate approval)

Only after the approved local scope and backup preparation are ready: confirm the exact development project and inspect the current ledger and objects again using ORGANIZATION-DEVELOPMENT-PREVIEW.md. Validate database backup and independent private Storage recovery; reconcile only evidence-confirmed historical migration effects, then apply the reviewed pending chain in order. Never use production, copy credentials into chat, grant blanket privileges or accidentally start external jobs. Run the signed-in read-only baseline first. A screen with a load error, placeholder data, malformed response, or an absent migration is not a pass. The development database changes require separate authorization.

Use two deliberately fictional test organizations A and B and approved test identities; do not use an existing customer account or actual personal information for write tests. Establish package/version, activated module, license, membership role, MFA level, record scope, hidden fields and the expected outcome for each fixture. Restore or remove only isolated QA fixtures after review.

## Gate 3 - identity and authorization matrix

| Test identity | Positive scenario | Negative scenario |
|---|---|---|
| Platform staff with approved Super Admin grants | Provision and review organization, package, subscription | No customer data without separately authorized temporary support access |
| Organization Owner, active Full | Owner onboarding, configuration, employee directory, authorized data | Cannot access B or platform admin through crafted routes, APIs, search, exports |
| Organization Administrator, active Full | Delegated role, invitation, module settings | Cannot escalate own scope, revoke last eligible admin, or bypass entitlement |
| General Manager | Authorized organization-level metrics and reports | No implicit security, ownership or platform billing actions |
| Sales Manager | Authorized team pipeline, assignment and approvals | No foreign-team records, self-approval or current-role bypass |
| Sales Executive | Own leads/deals/quotations, My Day, follow-ups | No peers' records or hidden prices/costs, including search/export |
| Marketing Manager/Executive | Authorized lead source and campaign views | No unrestricted financial/security or peer data |
| Finance Manager | Approved financial access and authorized approvals | No implicit platform subscription access or hidden cost values |
| Operations Manager | Scoped activity/calendar/workload | No new record scope from department, reporting line or branch |
| Support Agent/Standard Employee | Assigned or own authorized CRM work | No unrelated records or organization configuration |
| Lite | Explicit assigned restricted task capabilities only when approved runtime is armed | No Full CRM, unrestricted attachments/export, billing or role bypass |
| Billing-only | Explicit subscription/invoice/receipt capability only when approved runtime is armed | No operational CRM or unauthorized payment confirmation |
| Auditor | Authorized read/export only | No record mutation via UI, direct API or database |
| Custom role and multiple memberships | Exact effective scope per workspace and safe switching | No stale data/cache, hidden fields, previous workspace ID or unlicensed access |

For each identity, test both direct URLs and direct API/database access, not merely hidden navigation items. Verify suspended/deactivated, expired subscription/read-only, disabled module, missing seat and MFA requirements. Restricted runtime stays disabled by default until explicit test terms and approved enrollment are ready; never interpret synthetic fixture activation as a live license rollout.

## Gate 4 - business workflow acceptance

- Provision, invite, accept, verify existing identity, allocate capacity, reject concurrency and duplicate races; revoke/expire/reissue, switch workspace, protect last administrator, offboard and reassign supported records without deleting history or other memberships.
- Create and import lead through authorized routes. Validate partial import/error retry; duplicates reviewed explicitly; capacity-aware assignment, qualification/disqualification, recycling, contact-required conversion, optional company/deal, pipeline progression and won/lost validation.
- Create products, price lists and quotations with exact currencies; check private prices/costs and decimal limits. Submit to independent approver, reject/changes request, issue immutable approved version, revise and generate bilingual PDF; use only fictional responses. Preserve separate internal/customer status and no self-approval by default.
- Verify My Day, tasks, related records, checklists/comments, recurring activities, calendar workspace civil dates and availability; never treat no recorded block as confirmed availability. Notes/files must be private and access revalidated. Verify authorities on attachment upload, preview and download independently.
- Verify reporting dimensions and aggregation scope, shared views, table layouts, browser/account preference behavior, dashboard previews, saved report reauthorization and recorded manual run history. A draft, reminder, or manual run is not a general scheduled report engine.
- Validate subscription/license request transitions, pending seats, module dependency guards, manual billing reference and reconciled receipt. Do not activate a contracted price, class, invoice settlement or new identity provider enrollment from a fictional fixture outside the approved test environment.
- Verify audit events, notification and support access expiration/revocation, customer ticket history, and failed-operation recovery. No real email, Meta webhook, bank, or background job may be executed until configured sandbox and separate provider acceptance are approved.

## Gate 5 - visual and operational acceptance

Test the shared customer UI and selected matching Super Admin components at 320, 390, 768, 1024 and 1440 CSS-pixel widths in English and Arabic RTL; light and dark, keyboard, reduced motion and zoom. Check accessible field labels, Escape/focus restoration, menu/tab controls, responsive tables and keyboard alternatives, form validation, accurate action feedback, no page overflow or clipped labels, empty/loading/error states, real data after refresh, and no stale tenant data.

For each tested feature retain an exact date, code revision or source manifest, fixture role, expected outcome, actual outcome and reproducible evidence. Classify as Completed and Verified, Implemented but Requires Improvement, Partially Implemented, Not Implemented, External Configuration Required, Deferred, Not Applicable or Unable to Verify. Do not convert a skipped browser case, audit-only endpoint, code existence or passing unrelated unit test into a completed workflow.

## Gate 6 - canonical folder and later release

Only when the agreed local acceptance scope is completed, review deferred items and get cutover approval. Follow ORGANIZATION-CANONICAL-FOLDER-HANDOFF.md to protect unique source/config, transfer the verified organization-upgrade worktree into the original versioned folder, verify exact Git/Supabase connection and localhost, keep recovery evidence, and remove the redundant checkout only after explicit confirmation. Staging/production projects, independent database and Storage backup/restore, external integrations, release CI and hosted rollout are separate operations after approval.

## Local signed-in fixture evidence

Before actual signed-in acceptance, use a freshly built application and a separate verified loopback-only synthetic Supabase Auth fixture; use no live credentials or customer records. Use a fresh isolated server, confirm known fictional Lead and Contact rows and Dashboard totals on rendered EN and AR views, and ensure load errors are absent. Document fixture role, locale, exact source revision, and passes, failures and skips separately. A required role/locale skip is not a pass. Preserve the user's existing sessions and hosted settings.
