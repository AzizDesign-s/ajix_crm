# CLAUDE.md — rules for AI-assisted development on AJIX CRM

Read `docs/04-TECHNICAL-ARCHITECTURE.md` and `docs/21-ARCHITECTURAL-DECISIONS.md` first.

## Non-negotiables

1. **Security is in PostgreSQL.** Every new tenant table needs all of the following:
   - `organization_id uuid not null`
   - `unique (organization_id, id)`
   - composite FKs to tenant parents
   - `enable row level security`
   - policies built from `private.crm_can` / `private.org_access_level` / `private.module_enabled`
   - an audit trigger if the data is sensitive
   - a test in `tests/integration/db-security.test.ts`
2. **Never edit an applied migration.** Add a new file `supabase/migrations/2026…_name.sql`. New functions must be added to the hardening list in `…9000_function_grants.sql`: revoke from `public, anon`, then grant to the right roles. Service-role-only functions must also be revoked from `authenticated` there.
3. **Multi-table business operations are SECURITY DEFINER functions** with `set search_path = ''` and explicit permission checks. Guarded columns change only inside those functions (`private.allow_workflow` … `private.end_workflow`).
4. **Service role only in `src/lib/supabase/admin.ts`**, from server code that has already authenticated the caller (signature, cron secret, form key). Never import it in client components. Never prefix secrets with `NEXT_PUBLIC_`.
5. **Every export of a `"use server"` file is a public endpoint.** Each action must:
   - authenticate (`getWorkspace()` / `requirePlatformAction()`)
   - validate with Zod (`parseInput`)
   - run inside `runAction()`

   Put helpers in `server-only` modules.
6. **No fake functionality:**
   - no buttons without behaviour
   - no fabricated email or communication history
   - no WhatsApp API claims
   - no AI chatbot
   - no fixed passwords
   - no compliance claims

   An unconfigured integration must say "not configured".
7. **Docs must match code.** Update `docs/20-FEATURE-COMPLETION-REPORT.md` and `docs/18-QA-REPORT.md` with real results only.

## Conventions

- Next.js 16: `src/proxy.ts` (not middleware). `params` and `searchParams` are Promises. Lint with `eslint .`.
- Pages are server components that load data with `createClient()` from `@/lib/supabase/server`. Mutations are server actions in `src/features/<module>/actions.ts`. Client UI lives in `components.tsx`.
- Access checks in pages: `requirePermission("leads.read")`, `requireModule(...)`, `requirePlatform("billing.read")`. Hide UI with `can()` / `canWrite()` from `@/lib/permissions`.
- Lists are URL-driven: `parseListParams` with `sortable` and `filters` allow-lists. Use `escapeSearch` for `ilike`.
- Forms: `RecordForm` with a schema registered in `components/forms/record-form.tsx`. Schemas live in `src/lib/validation/schemas.ts`.
- Money: compute in SQL `numeric`. Use `src/lib/money.ts` only for previews, and keep it in sync with SQL.
- UI:
  - only semantic tokens (`bg-surface`, `text-muted`, …)
  - logical properties (`ms-`, `pe-`, `text-start`) for RTL
  - every input inside `FormField`
  - icon buttons need `aria-label`
- i18n: every user-visible string goes in `src/messages/en.json` **and** `ar.json`. Run `node scripts/check-i18n.mjs`.
- Embedded PostgREST selects between `packages` and `package_versions` must name the FK: `packages!package_versions_package_id_fkey(...)`.

## Before you finish a change

```bash
node scripts/check-i18n.mjs && npm run typecheck && npm run lint && npm run format:check && npm test
DATABASE_URL=postgres://… bash tests/db/reset-db.sh ajix_test --seed && TEST_DATABASE_URL=…/ajix_test npm run test:integration
npm run build
```
