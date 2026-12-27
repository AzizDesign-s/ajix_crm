# Organization upgrade: development-preview readiness

The local app is on `organization-upgrade`. The existing development Supabase is not the release target, and it has not been migrated by this organization-upgrade work.

## Confirmed preview diagnosis

A read-only privilege metadata check of the configured development project showed `authenticated` had no table SELECT privilege on `activities`, `leads`, `deals`, `organization_roles`, `organization_memberships`, `role_permissions` and `permissions`. The `modules` lookup was granted. The existing customer session can resolve its workspace, but several lists and dashboard queries cannot load. An empty or error-state screen is not proof that there are no records or that an organization feature is finished.

The local migrations address this incrementally:
- 10440 and 10530: specific metadata, team, activity and configuration privileges; sensitive profile/settings fields use guarded scoped RPCs rather than broad grants.
- 10450 / 10460: defensive dashboard/report RPCs with explicit tenant, row, field and currency checks; no reliance on raw table grants.
- 10470: guarded raw reads only when the relevant role has no hidden fields; restricted roles use fixed projections and safe scalar create/update paths.
- 10490 / 10540: separately authorized activity/record/file links, authored timeline content and scoped private upload metadata.
- 10500: quote pricing protection and scoped non-financial summary.
- 10520 / 10560: dormant Billing and Lite capability boundaries; current production launch constraints remain Full-only. Do not enable these classes before an approved commercial and portal workflow.

## Before a real development migration

1. Identify the exact configured development project, not production or a shared/test project; never paste secrets into chat.
2. Back up the database and separately account for Storage. Inspect the actual migration ledger/schema because historical scripts may have been applied manually; don't re-run existing non-idempotent definitions blindly.
3. Rehearse the final migration sequence from a compatible baseline against synthetic disposable PostgreSQL; run authorization, unit, TypeScript, lint, format, build and browser checks.
4. Review the pending SQL, particularly explicit Data API grants and changes to RLS/role/license policies. Request explicit approval for applying the reviewed migration sequence to the named existing development project.
5. Apply only to that verified development target; verify signed-in admin and employee UX plus role scopes with designated test accounts and synthetic records. Do not issue quotes, send email, mutate customer records, or touch production while validating.
6. If a feature depends on a new RPC or column, keep an explicit unavailable state until the schema is installed; never silently bypass security or fabricate data.

The local browser can display the current role-template editor and Help Center. Signed-out checks passed; credential-gated signed-in acceptance and the actual development schema migration remain separate.

## 15:11 UAE development schema reconciliation (read-only metadata)

The configured development project has no `supabase_migrations.schema_migrations` ledger. Representative Super Admin baseline objects exist, including branding, worker status, usage history, list layouts, onboarding tasks and sign-offs, Help articles, automation drafts, payment reconciliation, last-admin guard, dashboard preferences, saved analytics reports, and corresponding platform read RPCs. Organization-upgrade anchors `private.organization_seat_generations` (10120), `public.workspace_seat_summary` (10170), `public.workspace_safe_field_update` (10470), and `public.workspace_personal_performance` (10760) do not exist. This is consistent with a manually maintained baseline, but presence of an object is not evidence that every historical migration or exact function version was applied. Do not replay baseline blindly.

The local source now has restricted license lifecycle, capacity requests, and separate link-only issuance and acceptance for an existing confirmed identity, all runtime-off by default, with no automatic changes to agreements or live memberships. This replaces the earlier source-only description of dormant constraints, but the configured development database is unchanged. New identity signup, full real provider/SMTP acceptance, commercial enablement, and end-to-end signed-in access still require review. The next development migration rehearsal must compare the exact schema and function versions against the baseline and independently back up data before asking for an authorized application. The metadata check queried existence only, never customer rows or secret values.

### Actual application migration ledger and runner safety

The repository uses `ajix_meta.schema_migrations`, not the Supabase CLI ledger. A further read-only metadata query confirmed this custom ledger exists and records 42 files up to `20260101010100_platform_analytics_refresh.sql`. Out of 144 local migration files at the time, 102 were unrecorded, including 28 historical pre-organization files and 74 organization-upgrade files. Representative historical objects exist even when their filenames are unrecorded. The ledger therefore has gaps and cannot be treated as an exact migration history. Review and reconcile the earlier files against actual schema/function/policy definitions without falsely marking anything applied.

The old runner repeated historical `09000_function_grants.sql`, which grants execution broadly and could undo later explicit RPC security revocations. Its dry-run also created a ledger. The local runner now applies each migration once, takes a single-run advisory lock for mutation, refuses existing untracked or out-of-order ledger histories, and makes dry-run genuinely read-only. Four local unit cases and an empty/existing disposable dry-run proved no write or ledger creation. This intentionally blocks applying to the configured development project until the baseline is reconciled; no production/development SQL was changed. Do not use manual SQL as a workaround to skip this gate.

### Exact synthetic main fingerprint (15:30 UAE)

The read-only comparison tool `scripts/compare-development-baseline.mjs` was run against a new local empty schema created from exactly the 70 files on main at 3e1e272 and the configured development database. It emits names of mismatched objects only (the function/column definitions remain in memory). Full findings are in `ORGANIZATION-DEVELOPMENT-BASELINE-FINGERPRINT.json`.

- All 108 table definitions/RLS flags, 1062 column fingerprints and 180 policies matched; no missing or extra application objects in these categories.
- 595 of 596 constraints match: the slug check differs in resolved regex operand type, development `citext` and synthetic baseline `text`. Do not alter existing slug semantics automatically.
- 197 of 198 function fingerprints (definitions and anon/authenticated execution) match. `public.run_maintenance()` development still declares the original `r record`, not the corrected `scheduled_subscription record` in 10110. Its service-role execute remains true and authenticated false. This confirms that 10110 is genuinely needed; it remains unapplied.
- 84 of 108 authenticated table privilege fingerprints differ. The synthetic test stub intentionally gives broad defaults whereas the real development project has explicit narrower grants. This is **not** permission to grant broad defaults to the hosted project. Review required privileges individually, including historical grant-only migrations; newer workspace narrow grant migrations are designed for this difference.

Recommended reconciliation, after explicit approval and a verified backup: review the 27 earlier unrecorded files (excluding the genuine pending 10110) for data changes and each explicit grant as well as already matching DDL; only record confirmed effects, not just filenames. Preserve any intentional provider-specific differences and the existing least-privilege policy. Then apply the corrected 10110 and reviewed organization-upgrade migrations in their original order through the hardened runner; run an isolated schema/role acceptance and signed-in workspace review. The entire existing project has not been migrated or modified.

### 16:37 UAE targeted historical evidence (read-only, no hosted writes)

Checked the exact historical grant effects across 09100, 09310, 09320, 09400, 09410, and 09420 rather than relying on broad synthetic defaults. 75 of 79 original privilege checks matched. The four exceptions were direct platform staff columns (role/status/MFA/deactivation UPDATE) deliberately revoked by **10070_platform_staff_lifecycle**, so the current development database correctly denies those four writes. Never restore 09410's superseded grant. Both historical singleton seed rows (platform inbox defaults and dashboard preview release) already exist; only presence was inspected, not configuration values.

The 27 historical unrecorded migrations before the genuine pending 10110 are:
- 09100, 09200, 09300, 09310, 09311, 09320, 09400, 09410, 09420, 09425, 09430, 09440, 09450, 09500, 09510, 09610, 09620, 09710, 09719, 09720, 09730, 09740, 09760, 09770, 09780, 09781, 09790.

The final main schema fingerprints, explicit original grants after supersession and seeded-row presence now provide evidence that these historical effects are already present; they are **not yet recorded** in the hosted ledger. Recheck the evidence immediately before any separately authorized reconciliation, back up the exact development database and preserve Storage, and record only the reviewed historical effects in a transaction. 10110 remains genuinely missing and should be applied in order, followed by the approved organization migrations. Do not rerun historical broad/old grants or non-idempotent statements. The narrow missing workspace privileges will be introduced by the actual new migrations, not by manual blanket grants. Aji explicitly asked to finish the local plan first, so do not apply any hosted migration yet.
