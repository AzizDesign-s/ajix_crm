# 16 — Deployment Guide (Vercel + Supabase)

## 1. Production Supabase project

Use a **separate** Supabase project for production. Do not reuse the development project with seed data.

1. Apply migrations from your computer:
   ```powershell
   $env:DATABASE_URL="postgresql://…production…"; npm.cmd run db:migrate
   ```
2. Configure Auth exactly as in [14-SUPABASE-SETUP.md](14-SUPABASE-SETUP.md), using the production URL.
3. Do **not** run `db:seed`.

## 2. Vercel project

1. https://vercel.com → **Add New → Project** → import the GitHub repository. Framework is detected as Next.js. Leave the build command as `npm run build`.
2. **Environment Variables** (Production):

| Variable | Value |
| --- | --- |
| `NEXT_PUBLIC_APP_URL` | `https://crm.yourdomain.com` (no trailing slash) |
| `APP_ENV` | `production` |
| `NEXT_PUBLIC_SUPABASE_URL` / `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | from the production project |
| `SUPABASE_SERVICE_ROLE_KEY` | production secret key |
| `CRON_SECRET` | random, 16+ characters |
| `RESEND_API_KEY`, `EMAIL_FROM` | optional |
| `INTEGRATION_ENCRYPTION_KEY`, `META_*` | optional |

`DATABASE_URL` is **not** needed on Vercel. Only the npm scripts use it.

3. Deploy. Then:
   - Add `https://crm.yourdomain.com/api/auth/callback` to the Supabase redirect URLs, and set the Site URL.
   - Add your domain under Vercel → Settings → Domains.
4. Create the first Super Admin against production:
   ```powershell
   $env:NEXT_PUBLIC_SUPABASE_URL="…"; $env:SUPABASE_SERVICE_ROLE_KEY="…"; $env:NEXT_PUBLIC_APP_URL="https://crm.yourdomain.com"
   npm.cmd run bootstrap:super-admin -- --email you@yourdomain.com
   ```
5. Check `https://crm.yourdomain.com/api/health`. It should return `"status":"ok"`.

## 3. Cron

`vercel.json` registers a daily cron (Hobby plan limit). Vercel sends `Authorization: Bearer $CRON_SECRET` automatically. On Pro, raise the frequency. See [15-INTEGRATION-SETUP.md](15-INTEGRATION-SETUP.md).

## 4. Updating

1. Push to `main`.
2. Vercel builds and deploys.
3. If the release has new migrations, run `npm run db:migrate` against production **before** promoting the deployment.

Migrations are forward-only. Write a new migration to change the schema. Never edit an applied one.

## 5. Rollback

- Vercel → Deployments → previous deployment → **Promote** to roll back the code.
- Database changes need a corrective migration or a Supabase backup restore.
