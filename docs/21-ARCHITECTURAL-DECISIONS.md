# 21 — Architectural Decisions

Short ADRs. Each records the decision, why it was made, and its consequences.

### ADR-01 Security lives in PostgreSQL (RLS and definer functions)
- **Decision:** Every tenant rule (isolation, scope, module, subscription, approval rules) is enforced in the database. TypeScript permission helpers only hide UI.
- **Why:** The browser holds a Supabase client. Any rule enforced only in Next.js could be bypassed by calling the Data API directly.
- **Consequence:** Business operations that touch several tables are SQL functions. They are tested in `tests/integration` against real PostgreSQL.

### ADR-02 Composite tenant foreign keys
- **Decision:** `UNIQUE(organization_id, id)` on parents, with `FOREIGN KEY (organization_id, x_id)` on children.
- **Why:** This makes cross-tenant references impossible even for service-role code or bugs in policies.

### ADR-03 Workflow-guarded columns
- **Decision:** Columns such as deal stage, lead conversion state, and quotation totals and status can only change inside official functions. This uses transaction-local flags (`private.allow_workflow`).
- **Why:** It prevents skipping approval, required stage fields, or totals recomputation through a plain `UPDATE`.

### ADR-04 Versioned, immutable packages
- **Decision:** Subscriptions point at a published `package_version`. Published versions cannot be modified.
- **Why:** Price and limit changes must not silently change what existing customers bought.

### ADR-05 Field-level permissions in the app layer
- **Decision:** Hidden and read-only fields are redacted and stripped in server code. They are not enforced with column-level security.
- **Why:** Supabase's Data API selects whole rows, and per-role column grants do not fit tenant-defined custom roles.
- **Consequence:** This is a documented limitation ([12](12-SECURITY.md)). Moving sensitive fields to separate tables would close it.

### ADR-06 No generated Database types in application code
- **Decision:** The Supabase client is used without generated `Database` generics. Rows are typed at the call site.
- **Why:** The schema is large and was developed without a running Supabase CLI. `npm run db:types` can generate types for incremental adoption.
- **Consequence:** Query column names are not compile-time checked against the schema. Mistakes surface at runtime and are logged.

### ADR-07 Server actions with a uniform `ActionResult`
- **Decision:** All mutations use `runAction()`, which returns `{ ok, data | error, fieldErrors }`. Thrown `ActionError`s carry user-safe messages.
- **Why:** Consistent toasts and field errors, and no leaked stack traces.
- **Rule:** Every export of a `"use server"` file is a public endpoint. Helpers live in `server-only` modules.

### ADR-08 Money as NUMERIC and BigInt
- **Decision:** PostgreSQL `numeric` is the source of truth. `src/lib/money.ts` mirrors its rounding with BigInt minor units, for previews.
- **Why:** Avoids floating-point drift between the screen, the PDF, and the stored totals.

### ADR-09 URL-driven lists
- **Decision:** Search, filters, sort, and page are URL parameters, parsed with allow-lists, and queried server-side with `count: exact`.
- **Why:** Lists can be shared and bookmarked. Data stays scalable without loading everything into the client.

### ADR-10 Optional integrations degrade honestly
- **Decision:** Each integration has a boolean in `integrations`. Features check it and show "not configured" instead of faking success.
- **Why:** This is a project rule: no non-functional buttons and no fabricated communication history.

### ADR-11 Cron plus inline automation draining
- **Decision:** The daily Vercel cron handles time-based work. `after()` drains the automation queue after each successful server action.
- **Why:** The Vercel Hobby plan allows only daily crons, while automations should react within seconds.

### ADR-12 Next.js 16 `proxy.ts`
- **Decision:** Locale routing, the CSP nonce, and Supabase session refresh run in `src/proxy.ts`. Authorization does **not** rely on the proxy. Every page and action re-checks.
- **Why:** Middleware-only authorization is fragile (CVE-2025-29927 class). Defense in depth.
