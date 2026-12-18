# 14 — Supabase Setup (reference)

The beginner walk-through is in [13-INSTALLATION-GUIDE.md](13-INSTALLATION-GUIDE.md). This page explains what the migrations create and what must be configured by hand.

## Created by migrations (`npm run db:migrate`)

- Schemas `public` and `private`. The `private` schema holds helpers and is not exposed through the Data API. `ajix_meta` holds the migration log of the migrate script.
- 84 tables with RLS, 179 policies, triggers, and SECURITY DEFINER functions.
- Reference data:
  - 18 modules and their dependencies
  - 61 organization permissions
  - 23 platform permissions
  - 7 platform roles
  - platform settings
  - feature flags
- Storage buckets `crm-files` (private, 20 MB) and `org-branding` (private, 2 MB) with policies and a quota trigger.
- Function privileges hardened by `…9000_function_grants.sql`, which is re-applied on every migrate.

## Configure manually in the dashboard

| Setting | Value |
| --- | --- |
| Auth → Email provider | Enabled. **Sign-ups disabled** (invitation only). |
| Auth → URL configuration | Site URL = app URL. Redirect URL = `{APP_URL}/api/auth/callback` for every environment. |
| Auth → MFA | TOTP enabled |
| Auth → Password policy | Recommended minimum length 10 |
| Auth → SMTP | Recommended for production (custom sender domain) |
| Data API → Exposed schemas | `public` only (the default) |

## Keys

| Key | Where it is used | Exposure |
| --- | --- | --- |
| Publishable / anon | Browser and server (user sessions) | Public by design; RLS protects data |
| Secret / service_role | `src/lib/supabase/admin.ts`, scripts | **Server only.** Bypasses RLS. |
| Database URL | npm scripts only | Never deployed to the browser; not needed on Vercel |

## Verifying the installation

Run in the SQL editor:

```sql
select count(*) from pg_tables where schemaname = 'public';                 -- 84
select count(*) from pg_tables where schemaname = 'public' and not rowsecurity; -- 0
select key from public.modules order by sort_order;                          -- 18 rows
select id, public from storage.buckets;                                      -- both false
```

## Backups

Supabase takes daily backups on paid plans. Point-in-time recovery is an add-on. Test a restore before go-live, and export important data regularly (Settings → Data in each workspace).
