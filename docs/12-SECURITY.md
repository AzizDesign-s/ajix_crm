# 12 — Security

This is a description of the controls in the code. It is **not** a certification. AJIX CRM has not been audited against ISO 27001, SOC 2, or the UAE PDPL.

## Tenant isolation

- RLS is enabled on all 84 `public` tables, with 179 policies. Policies call `private.*` SECURITY DEFINER helpers with `search_path = ''`.
- Composite foreign keys `(organization_id, id)` prevent cross-tenant references even for code that bypasses RLS.
- Every PostgreSQL function's `EXECUTE` grant is revoked from `PUBLIC`/`anon`. Migration 9000 then grants only what each role needs. Ingestion and job functions are executable by `service_role` only.
- Integration tests prove the isolation rules on a real PostgreSQL 16 database (31 tests). They cover:
  - cross-tenant read, write, and FK attempts
  - scope rules
  - privilege escalation through roles
  - MFA for staff
  - suspended and expired organizations
  - module gating
  - seat limits
  - support grants
  - quotation self-approval and immutability
  - audit immutability
  - webhook idempotency
  - lead capture permissions

## Secrets

- The service-role key, the Resend key, the Meta secret, the encryption key, and the cron secret are read only in `src/config/server-env.ts`, which is a `server-only` module. They are never prefixed `NEXT_PUBLIC_`. `npm run env:check` fails if a secret-looking variable is public.
- Meta page tokens are stored encrypted with AES-256-GCM (`src/lib/security/crypto.ts`).
- `.env*` files are git-ignored, and the release ZIP excludes them.

## Authentication

Supabase Auth (email and password). Public sign-up is disabled: users join only by invitation.
- Invitations use a random token stored as a hash, expire after 7 days, and are single use.
- Password reset goes through the Supabase email link to `/api/auth/callback`. The `next` parameter must be a same-site path, which prevents open redirects.
- TOTP MFA: enrolment and challenge at `/mfa`. Platform staff with `mfa_required` get no permissions until the session reaches AAL2.
- No fixed passwords anywhere:
  - The bootstrap script uses Supabase invitations or a one-time recovery link.
  - The dev seed uses a random password per run or `DEV_SEED_PASSWORD`.

## Application layer

- Server actions validate every input with Zod and return generic errors. Database errors are mapped to friendly messages, and details are logged server-side with secrets redacted.
- Helpers are kept in `server-only` modules so they are not exposed as public server-action endpoints.
- Uploads:
  - MIME type and extension allow-list
  - 20 MB limit
  - magic-byte sniffing (a renamed executable is rejected)
  - sanitised file names
  - files go to private buckets and are served through signed URLs that expire in minutes
- CSV export guards against formula injection (`= + - @` prefixed).
- Search input is escaped for PostgREST. Sorting and filters use allow-lists.
- Notification links must be same-site paths.

## HTTP

- `proxy.ts` sets a per-request nonce CSP: `default-src 'self'`, nonce-based scripts, `frame-ancestors 'none'`, and `connect-src` limited to the Supabase URL.
- `next.config.ts` adds HSTS, `X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy`, `Permissions-Policy`, and COOP.
- `/api/*` responses are `no-store`.
- Rate limiting is backed by PostgreSQL when the service role is configured, otherwise in memory. It covers public forms and authentication actions.

## Webhooks and public endpoints

- Meta: HMAC-SHA256 signature over the raw body with a constant-time comparison. Events are idempotent through a unique `(provider, event_id)`.
- Web forms: origin allow-list, honeypot, rate limit, schema validation. The organization is resolved from the form's key, never from the request body.
- Cron: bearer secret with constant-time comparison.

## Audit

`audit_logs` is append-only (a trigger blocks UPDATE and DELETE). Entries are written by triggers on sensitive tables and by every privileged RPC. They are visible to organization administrators (their own organization) and to platform auditors.

## Known limitations

- Field-level hiding is enforced in the app layer, not by RLS (see [07](07-ROLES-AND-PERMISSIONS.md)).
- The in-memory rate-limit fallback is per instance.
- Malware scanning of uploads is not implemented. Only type and magic-byte checks are applied.
