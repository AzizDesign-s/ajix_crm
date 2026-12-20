# Super Admin V2 - local QA checkpoint

This is an implementation checkpoint, not V2 acceptance or production approval. The approved requirement matrix is the scope. A route, screenshot, or passing unit test does not mark a workflow complete.

## Evidence already collected

- Windows checkout: full type check, 200 unit tests, 969 EN/AR keys in sync, and local production build passed. The build did not deploy anything.
- Signed-in Edge: Security Center, Customer Health & Success, Payment Register, record search, Help Center editor and the cross-device saved-views controls opened. Search matched the synthetic Cedar workspace. This is a spot-check, not a full role/browser matrix.
- QA database: migrations 09820 (saved list views), 09830 (onboarding tasks), 09840 (first staff response), and 09850 (Help editor) passed synthetic transactional testing before applying only those migrations to QA. No synthetic fixtures persisted. QA migrations 09860 (dormant drafts) and 09880 (manual preview history) were enabled after rollback checks verified MFA requirements, bounded inputs, and auditable match counts. No scheduled jobs or notifications were enabled.
- Two active synthetic QA tenants verified own-organization visibility, denied cross-tenant updates, and denial of four platform-only RPCs. The check was rolled back.
- No push, production change, real notification delivery, payment movement, or production job execution was performed.

- Edge automated access checks: four desktop/mobile cases passed. Five protected routes redirected with the correct EN/AR return path, and Audit and Billing CSV returned no data signed out.
- QA migrations 09900 (manual payment link) and 09910 (internal daily deadline evaluation) passed rollback-first tests and are installed only in QA. Payment tests covered MFA, duplicate line and payment protection, idempotency, single audit row and unchanged balance. Automation tests covered preview requirement, pause, service-role-only execution, a recorded test run, duplicate rejection and audit. The QA schedule remains paused and no synthetic links/runs persisted.
- Dashboard Customize leaves existing defaults intact and always shows key metrics. The signed-in dialog was opened and canceled in Edge. Account layout sync is implemented; PostgreSQL account isolation and stale writes passed. Two independent signed-in Edge profiles also verified save, cross-profile sync, reset, and reload after fixing initial-load preference hydration.

- QA role matrix passed for Full Admin, audit-only staff, missing MFA, deactivated staff, and nonstaff against Audit, saved-view, editor, and Automation database gates. Synthetic actors were removed by rollback.
- QA migrations 09920 and 09930 passed rollback tests for prospective Support response targets, MFA and roles, bilingual revisions, archived versions, and restricted article visibility. QA Support target remains unset; no real article was published. The signed-in Support control was verified in Edge.
- QA migration 09940 passed rollback testing for masked invitation results, MFA, organization scoping, expiry, repeat revocation, and exactly one audit event. The schema is installed only in QA; no real invite was revoked or sent.


- QA draft invoice AJX-INV-2026-00001 downloaded in signed-in Edge; the file has a valid PDF signature and contains 13,804 bytes. The invoice was not issued.
- Migration 09950 was tested with two concurrent sessions at Read Committed, Repeatable Read, and Serializable in a private disposable schema. Each run preserved one active administrator; inactive cleanup remained allowed. All fixture objects were removed before enabling the guard in QA.
- QA migrations 09960 and 09970 passed rollback testing for self-only dashboard preferences, stale-write rejection, Help peer review, prevention of self-approval, and invalidation of approval after edits. No real preferences or articles were changed.
- QA migrations 09980 and 09990 passed rollback testing for permission-scoped module change history and handover sign-off (active organization admin, eligible subscription, no open tasks, signed-off audit). No real workspace was signed off.


- QA migration 10000 passed rollback testing for invite rotation: organization and MFA gates, old link invalidation, hashed replacement, and token-free audit. Enabled in QA only. Manual copy is not provider delivery; no real invitation was changed or sent.
- Mock Resend transport cases verify missing configuration, failed/timeout handling and a stable retry idempotency key; no live email or provider validation was performed.
- The local logical-restore drill fails closed on invalid endpoints or existing data. Three safety tests passed. No isolated PostgreSQL restore listener was present, and full Supabase database/Auth/storage restore remains a release gate.


- Hosted backup and restore is deferred by owner direction until Super Admin, Admin, and User development have all finished. A checksum-verified portable PostgreSQL instance restored two synthetic fixture rows on loopback, and refused a second restore into the now-populated target. No live database or storage was restored.
- QA 10010-10030 passed rollback tests and were applied only to QA: onboarding presets, actual per-workspace recorded usage and self-only Modules/Announcements table layouts.
- QA 10040-10060 passed rollback tests and were applied only to QA: read-only entitlement preview; internal SLA marking with no notifications; table layout extension to Organizations, Billing, Subscriptions and Audit.
- Two independent signed-in Edge profiles verified Modules column sync and resetting/reloading a protected default. The signed-in Analytics completed-month comparison rendered. The synthetic identity and settings were removed.
- Local environment has no verified dedicated payment/bank-feed sandbox or isolated email credentials. The configured mail key was not used to send anything, and verification did not run the broad maintenance worker against QA jobs.


- All six configured lists now passed two-profile Edge table sync and reset checks: Modules, Announcements, Organizations, Billing, Subscriptions, and Audit.
- QA 10080/10090 added read-only custom Analytics ranges and private saved definitions. Synthetic rollback verified UTC equal-length comparisons, single-currency totals, excluded drafts, permissions, and revision conflict protection. Signed-in Edge verified selected metrics, matching CSV, saved report reopen/remove, and signed-out export denial.
- Dedicated email, bank-feed, and scheduler sandbox verification remains blocked on isolated provider setup; see SUPER-ADMIN-V2-PROVIDER-VERIFICATION.md. Report delivery scheduling was not enabled.


- The report configuration link was verified signed in and signed out: dates, currency and selected metric IDs only; no saved name, output, records or credentials, and access still enforced.
- The protected daily/weekly report preview shows the next UTC run and the complete reporting window. It does not persist a schedule, execute a report, or deliver it; recurring production delivery remains open.

## Open acceptance gates

| Area | Working slice | Evidence needed before marking complete |
|---|---|---|
| Access & staff | Shared authenticated platform guards, Audit filter validation, Security Center for current session | Run permission matrix for Super Admin, limited staff, no-MFA session, suspended staff, workspace member, signed-out. Verify two independent tenant accounts for authorization and export boundaries; staff session revoke and last-admin protections need separate proof. |
| Personalization | Browser saved views and optional per-account saved views in QA | Verify read/write and revision conflict on two independent signed-in sessions, tenant/staff separation, table/layout preferences across devices, widget edit/cancel/reset. |
| Organizations / onboarding | Shared lists, read-only handover signals, audited assignable onboarding tasks | Verify eligible assignee behavior, permission/error states, task closure, invitation lifecycle, templates and actual handover completion separately. |
| Subscription / packages / modules | Renewal/trial/grace queues, package comparison and safe prefill | Verify workflows with real QA fixtures and account permissions; verify entitlement impact and history. Avoid adding silent auto-renewal or modifying customer packages in QA. |
| Billing / payments | Invoice aging, protected CSV, recorded payment register, statement-entry match preview | Verify duplicate and currency handling, PDF downloads, authorization, and appropriate QA workflow end to end. An identical register entry is not proof of bank settlement. Do not act on live payment providers. |
| Support / announcements | Staff reply drafts, ticket age, first public staff response, publication review | Validate ticket tracking in signed-in UI, audited action permissions and SLA policy with owner-approved targets. Verify provider delivery only in sandbox. |
| Analytics / customer health / usage | Permission-scoped real signals and current-page usage CSV | Verify representative QA records, freshness, aggregate vs tenant access, localization, larger-page performance and scoped reports. Do not invent scores or missing telemetry. |
| Help Center | Bilingual internal drafts and explicit publishing plus static guides | Verify editorial permission, archive/revisions and separate reviewer requirements if in scope. Confirm published content visibility by role before any real article is published. |
| Automation / integrations / operations | Deadline previews and safe dormant rule definitions | Verify run history and idempotency in QA before enabling any scheduler. Live automation requires scoped real actions, ability to stop/roll back, and provider sandbox evidence. Workflows that send to customers must not be enabled by a QA test. |
| Governance / recovery | Retention deadline UI and bounded metadata exports | Run backup and restore on isolated disposable infrastructure using non-production sample data. Record restore time, validate resource integrity and visibility, and never restore into production as a test. |
| Release | Local production build passed at this checkpoint | Rerun the final code's checks including build, role and two-tenant test suite, EN/AR, keyboard, mobile and reduced motion. Update the requirement matrix from observed evidence. Owner review precedes a GitHub push or any deployment. |

## Private recurring reports

- The local Analytics schedule screen saves one private daily or Monday-UTC report per verified staff account. The latest result uses the same date-range calculator as on-demand reports. Enabling or renewing requires MFA, expires after 30 days, and does not enable external delivery.
- The isolated QA fixture transaction verified the report run, exact totals parity, duplicate prevention, account isolation, service-only worker permission, MFA factor revocation, disable, and complete rollback. The reviewed schema was then applied only to QA with no schedule enabled.
- Local typecheck, 200 unit tests, 969 bilingual keys and the local Next.js production build passed. The actual external scheduler trigger, dedicated email delivery, and bank feed remain unverified; no provider endpoint was called.
- Hosted backup and restore is deferred until Super Admin, Admin and User development are complete. Nothing was pushed or deployed.

