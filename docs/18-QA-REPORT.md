# 18 — QA Report (v1.0.0)

All results below come from commands executed in the build environment on 2026-12-01:
- Linux, Node 22
- PostgreSQL 16.15 with the Supabase stub
- Google Chrome for Playwright

Nothing is reported that was not run.

## Results

| Check | Command | Result |
| --- | --- | --- |
| i18n parity | `node scripts/check-i18n.mjs` | ✅ 953 keys in both `en` and `ar` |
| Type check | `npm run typecheck` | ✅ 0 errors |
| Lint | `npm run lint` | ✅ 0 errors, 2 warnings (React Compiler skips optimising TanStack Table and react-hook-form `watch`; informational) |
| Formatting | `npm run format:check` | ✅ all files formatted |
| Unit tests | `npm run test:unit` | ✅ 22 / 22 passed (4 files) |
| DB integration tests | `reset-db.sh ajix_test --seed` + `npm run test:integration` | ✅ 31 / 31 passed on PostgreSQL 16 |
| Production build | `npm run build` | ✅ success (90 dynamic routes, proxy) |
| E2E smoke | `npm run test:e2e` (system Chrome, desktop + Pixel 7) | ✅ 10 passed, 2 skipped (signed-in test needs a real Supabase user) |
| Dependency audit | `npm audit` | ✅ 0 vulnerabilities (after `uuid` override; exceljs round-trip verified) |
| Migrate script | `npm run db:migrate` on an empty database, twice | ✅ applies 14 files, second run only re-applies the grants file |
| Seed guard | `APP_ENV=production npm run db:seed`; remote URL without `--allow-remote` | ✅ both refused with exit code 1 |
| Runtime smoke | `next start` + curl | ✅ `/en/login` and `/ar/login` 200 (`dir="rtl"`), `/en/app` and `/en/admin` → 307 to login, CSP and X-Frame-Options present, cron/webhook 503 when unconfigured |
| Visual check | Screenshots of login in EN light and AR dark | ✅ correct layout and mirroring (one hard-coded English label found and fixed) |
| PDF Arabic shaping | Rasterised generated PDF | ✅ correct shaping and RTL |
| Release ZIP | Extracted `AJIX-CRM-v1.0.0.zip` into an empty folder → `npm ci` → i18n, typecheck, unit tests, `next build`, DB tests | ✅ all passed from the extracted copy (0 vulnerabilities) |

## Database tests (31)

- prevents cross-tenant reads
- prevents cross-tenant writes
- blocks cross-tenant foreign keys even when IDs are known
- limits standard users to their own records
- gives managers team scope and admins full scope
- reports are limited to records the user can see
- denies anonymous access to tables and privileged functions
- standard users cannot manage roles or memberships
- delegation cannot exceed the delegator's own access
- the last organization administrator cannot be removed
- platform staff cannot read customer CRM data without an approved grant
- platform permissions require MFA (aal2) when enforced
- suspended organizations lose access
- deactivated users lose access
- expired subscriptions become read-only and keep data
- modules outside the entitlement are inaccessible
- deactivated modules are inaccessible even when entitled, and data is preserved
- downgrades keep data while removing access to modules outside the new package
- enforces the subscription seat limit
- requires customer approval, is scoped, and expires
- prevents quotation self-approval and enforces separate state machines
- converts leads transactionally and idempotently
- requires a contact for conversion
- validates deal stage transitions on the server
- detects duplicates without merging and supports controlled review
- keeps audit logs append-only
- treats duplicate webhook deliveries idempotently
- runs automation with loop protection
- captures web-form leads only for allowed origins and active, entitled organizations
- does not let signed-in users or anonymous callers invoke lead-capture functions
- ingests Meta leads idempotently and only for connected pages

## Not verified (no live Supabase available)

These paths compile and type-check but were **not executed** against Supabase:
- PostgREST `.select()` strings, including embedded relations
- Supabase Auth flows: sign-in, reset email, invitation acceptance via the UI, TOTP enrolment
- Storage uploads and signed URLs
- Resend delivery
- Meta Graph API calls
- Migrations on *hosted* Supabase (verified only on PostgreSQL 16 with a stub of the `auth` and `storage` schemas)

**Run the manual checklist in [17-TESTING-GUIDE.md](17-TESTING-GUIDE.md) on a Supabase project before production use.**

## Issues found and fixed during QA

- The workflow flag persisted for the whole transaction. Added `end_workflow()`.
- Functions were executable by `PUBLIC` by default. Added hardening migration 9000. New lead-capture functions are revoked from `authenticated`.
- Audit trigger conflicted with organization purge. Fixed.
- Double rounding in `money.ts`. Fixed, with tests.
- A helper exported from a `"use server"` file was a public endpoint (invitation email spam vector). Moved to a `server-only` module.
- A non-page export in a page file was removed.
- React lint (purity and set-state-in-effect) fixed with `useSyncExternalStore` and render-time state reset.
- The not-found page was streamed with HTTP 200. Moved the loading boundary into the portals. The status is still 200 for unknown URLs (documented limitation).
- Arabic auth screen showed English feature labels. Localised.
- The platform settings screen implied every setting takes effect. Wording corrected to state that only `identity` is used.

## Known issues

See [22-PRODUCTION-READINESS.md](22-PRODUCTION-READINESS.md#known-limitations).
