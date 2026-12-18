# 19 — Troubleshooting

| Symptom | Cause / fix |
| --- | --- |
| `npm.ps1 cannot be loaded because running scripts is disabled` | Use `npm.cmd …`, or run `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned` once. |
| `'node' is not recognized` | Node.js is not installed or the terminal was opened before installing. Reinstall Node.js 22 LTS and reopen VS Code. |
| `npm ci` fails with `EBADENGINE` | Node is older than 20.9. Install Node 22 LTS. |
| `npm ci` fails with `EPERM` / file locked | Close other terminals and VS Code windows running `npm run dev`, then retry. Antivirus can lock `node_modules`: retry once. |
| Page says *Supabase is not configured* | `.env.local` is missing or has empty `NEXT_PUBLIC_SUPABASE_*`. Restart `npm run dev` after editing it. |
| `npm run env:check` says a key "must never be exposed" | You named a secret `NEXT_PUBLIC_…`. Remove the prefix. |
| `db:migrate`: `password authentication failed` | Wrong database password in `DATABASE_URL`. Reset it in Supabase → Database settings. |
| `db:migrate`: `getaddrinfo ENOTFOUND` / timeout | Use the **Session pooler** connection string (IPv4). The direct connection may be IPv6-only. |
| `db:migrate`: `relation "auth.users" does not exist` | You are pointing at a plain PostgreSQL, not Supabase. For local tests use `tests/db/reset-db.sh`, which loads a stub. |
| A migration failed halfway | Each file runs in a transaction, so nothing was half-applied. Fix the cause and run `db:migrate` again. |
| Login works but you land on `/unauthorized` | The user has no organization membership or platform role. Use the bootstrap script or an invitation. |
| Super Admin pages redirect to `/mfa` | Expected. Platform staff must complete TOTP (AAL2). |
| Invitation email never arrives | Resend is not configured or the domain is not verified. Copy the invite link shown after inviting. |
| Password-reset link opens *invalid link* | Add `{APP_URL}/api/auth/callback` to Supabase → Auth → Redirect URLs, and check that Site URL matches. |
| A module shows *Module unavailable* | It is not in the package (Super Admin → Organization → Entitlements), or not activated (Settings → Modules), or a dependency is off. |
| "Seat limit reached" | Raise the user limit (Super Admin → Subscription → Update limits) or deactivate a user. |
| Everything is read-only with a banner | The subscription expired. Renew or activate it in Super Admin. |
| Web form returns 503 | `SUPABASE_SERVICE_ROLE_KEY` is not set on the server. |
| Web form returns 400 "not allowed" | The site's origin is not in the form's allowed origins. Include the scheme, no trailing slash. |
| Meta webhook verification fails | `META_WEBHOOK_VERIFY_TOKEN` differs from the token in the Meta dashboard. Or the app URL is not public (`localhost` is not reachable by Meta: use the deployed URL). |
| Meta leads logged as *failed* | Expired page token or missing `leads_retrieval` permission. Reconnect the page with a fresh long-lived token. |
| PDF shows boxes instead of Arabic | `public/fonts` is missing from the deployment. Do not delete it. `next.config.ts` includes it in the PDF routes' file tracing. |
| Unknown URLs show the not-found page with status 200 | Known Next.js streaming behaviour (see [22-PRODUCTION-READINESS.md](22-PRODUCTION-READINESS.md)). The page is marked `noindex`. |
| `next build` runs out of memory on a small machine | Run `$env:NODE_OPTIONS="--max-old-space-size=4096"; npm.cmd run build`. |
