# 04 — Technical Architecture

## Stack

| Layer | Choice |
| --- | --- |
| Framework | Next.js 16 App Router, React 19, TypeScript strict (`noUncheckedIndexedAccess`) |
| Styling | Tailwind CSS v4 with semantic tokens in `src/styles/globals.css` (light and dark) |
| i18n | next-intl 4, `src/messages/en.json` and `ar.json` |
| Data | Supabase PostgreSQL with RLS, Supabase Auth (incl. TOTP MFA), Supabase Storage (private buckets) |
| Forms | react-hook-form with Zod 4 schemas (`src/lib/validation/schemas.ts`) |
| Tables | @tanstack/react-table v8, server-side pagination via URL parameters |
| Charts | recharts, lazy loaded (`src/components/charts`) |
| PDF | @react-pdf/renderer with IBM Plex Sans Arabic and Inter fonts from `public/fonts` |
| Email | Resend (optional) |

## Request flow

1. **`src/proxy.ts`** (Next 16 replacement for middleware):
   - locale routing
   - per-request CSP nonce
   - Supabase session refresh
   - redirect to `/login` for protected paths
2. **Server components** load data with the per-request Supabase client (`src/lib/supabase/server.ts`), which carries the user's JWT. RLS decides what is returned.
3. **Mutations** are server actions:
   - Each file starts with `"use server"`.
   - Each action is wrapped in `runAction()` from `src/lib/actions.ts`. Errors map to friendly messages, and the result is a typed `ActionResult`.
   - Inputs are validated with Zod. Permissions are checked for usability with `src/lib/permissions.ts`.
   - Multi-step business operations call **SECURITY DEFINER PostgreSQL functions**, which re-check every permission.
4. **Service role** (`src/lib/supabase/admin.ts`, marked `server-only`) is used only by:
   - public web-form capture
   - the Meta webhook
   - cron and background jobs
   - rate limiting
   - reading the platform's public invoice identity
   - the bootstrap script

## Server-side business logic in PostgreSQL

Migrations live in `supabase/migrations`:

| Migration | Purpose |
| --- | --- |
| 0100 foundation | extensions, `private` schema, helpers |
| 0200 platform | profiles, platform users and roles, modules, packages, subscriptions, billing, support, audit, jobs, webhooks, rate limits |
| 0300 org access | org roles and permissions, memberships, invitations, access functions |
| 0400 crm | all CRM tables |
| 0500 crm workflows | lead and deal guards, conversion, duplicates, quotation engine |
| 0600 platform ops | provisioning, subscriptions, entitlements, roles, billing, support, jobs, maintenance |
| 0700 rls | all policies |
| 0800 reference data | modules, permissions, platform roles, settings |
| 0900 storage | private buckets and policies, storage quota |
| 1000 context and reporting | workspace context, dashboards, reports, search, timeline |
| 1100 automation | event queue and executor (loop-safe: depth ≤ 3, hourly limit) |
| 1200 exports | export audit |
| 1300 lead capture | web form and Meta ingestion (service role only) |
| 9000 function grants | privilege hardening; re-run on every migrate |

Workflow guards use transaction-local flags (`private.allow_workflow`). Protected columns such as deal stage, conversion fields, and quotation totals can only change through the official functions.

## Background work

`/api/cron/maintenance` (protected by `CRON_SECRET`) runs:
- `run_maintenance()` — subscription period ends, grace expiry, overdue invoices, expired support grants
- `process_automation()`
- background jobs, currently `email.send`

Automation is also drained right after every successful server action, via `next/server` `after()`. Workflows therefore react within seconds even when cron runs only once a day.

## Folder map

```
src/app            routes (auth, workspace, platform, api)
src/components     ui/, data-table/, forms/, layouts/, charts/, kanban/, shared/
src/features/*     per-module actions (server) and components (client)
src/lib            auth, supabase clients, permissions, money, csv, import, security, pdf, email, jobs
src/config         env, navigation, site constants
supabase/          migrations, seed.sql, config.toml
scripts/           migrate, seed, bootstrap, env check, jobs, types, i18n check
tests/             unit, integration (real Postgres), e2e (Playwright), db stubs
```
