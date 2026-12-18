# 17 — Testing Guide

| Command | What it runs | Needs |
| --- | --- | --- |
| `npm run typecheck` | `tsc --noEmit` (strict) | — |
| `npm run lint` | ESLint (next core-web-vitals and TypeScript, React compiler rules) | — |
| `npm run format:check` | Prettier | — |
| `node scripts/check-i18n.mjs` | en/ar key parity | — |
| `npm test` / `npm run test:unit` | Vitest unit tests (`tests/unit`) | — |
| `npm run test:integration` | Vitest against real PostgreSQL (`tests/integration`) | PostgreSQL 15/16, `TEST_DATABASE_URL` |
| `npm run test:e2e` | Playwright smoke tests (`tests/e2e`) | `npm run build` first; Chromium |

## Unit tests (`tests/unit`)

| File | Covers |
| --- | --- |
| `money.test.ts` | Line, document, and invoice totals; rounding; tax categories |
| `permissions.test.ts` | Permissions, module gating, read-only access, scopes, field redaction |
| `csv-import.test.ts` | Formula-injection guard, BOM, header mapping, row validation, phone matching |
| `security.test.ts` | AES-GCM tamper detection, Meta signature, payload parsing, upload sniffing, list-param allow-lists, search escaping |

## Database integration tests (`tests/integration/db-security.test.ts`)

The tests create a database from `tests/db/supabase-stub.sql` (a minimal stand-in for Supabase's `auth` and `storage` schemas and roles), all migrations, and the seed. They then act as specific users by setting `request.jwt.claims` and switching to the `authenticated` role, exactly as PostgREST does.

To run locally with any PostgreSQL 16 (for example from the Windows installer, or Docker `postgres:16`):

```bash
DATABASE_URL=postgres://postgres:postgres@localhost:5432 bash tests/db/reset-db.sh ajix_test --seed
TEST_DATABASE_URL=postgres://postgres:postgres@localhost:5432/ajix_test npm run test:integration
```

On Windows, run the first line in Git Bash.

## End-to-end tests (`tests/e2e`)

```bash
npm run build
npx playwright install chromium
npm run test:e2e
```

Without Supabase credentials, the public tests run against dummy values:
- login in EN and AR
- RTL
- redirects to login
- security headers
- cron protection

The signed-in test runs only when `E2E_EMAIL` and `E2E_PASSWORD` are set (a seeded user on a real Supabase project). `E2E_BASE_URL` tests a deployed site. `E2E_CHANNEL=chrome` uses an installed Chrome.

## CI

`.github/workflows/ci.yml` runs every check above on each push and pull request, including the database tests against a `postgres:16` service container and the Playwright smoke tests.

## Manual test checklist (with seed data)

1. As `admin@ajix.dev`:
   - enrol MFA
   - create an organization in the wizard
   - copy the invitation link
   - change its package
   - suspend and reactivate it
2. Accept the invitation in a private window and set a password.
3. Activate modules in Settings, then invite a user.
4. Create a lead, convert it, move the deal on the board, and create a quotation.
5. Submit the quotation and approve it as a manager (not as the creator), then download the PDF in EN and AR.
6. Import a small CSV of leads that repeats an existing email, then review the duplicate under Leads → Duplicates.
7. Create a web form and submit to it with `curl`.
8. Request support access from the Super Admin side, then approve it in the customer workspace.
