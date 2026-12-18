# 13 — Installation Guide (Windows 11, step by step)

This guide assumes Windows 11, VS Code, PowerShell, and a free Supabase cloud project. **No Docker or WSL is needed.** Copy each command exactly.

> **PowerShell tip.** If you see *"npm.ps1 cannot be loaded because running scripts is disabled"*, either type `npm.cmd` instead of `npm` (for example `npm.cmd install`), or run this once and answer **Y**:
> ```powershell
> Set-ExecutionPolicy -Scope CurrentUser -ExecutionPolicy RemoteSigned
> ```

## 1. Install the tools

1. **Node.js 22 LTS** (20.9 or newer works). Download the *Windows Installer (.msi)* from https://nodejs.org and keep the default options.
2. **Git.** Download from https://git-scm.com/download/win and keep the defaults.
3. **Visual Studio Code.** Download from https://code.visualstudio.com.
4. Close and reopen PowerShell, then check the versions:
   ```powershell
   node -v
   npm.cmd -v
   git --version
   ```
   `node -v` must print `v20.9` or higher.

## 2. Extract and open the project

1. Right-click `AJIX-CRM-v1.0.0.zip` → **Extract All…** → choose `C:\Projects\` → **Extract**.
2. Open VS Code → **File → Open Folder…** → select `C:\Projects\AJIX-CRM-v1.0.0` (the folder that contains `package.json`).
3. Open the terminal with **Terminal → New Terminal** (or press <kbd>Ctrl</kbd>+<kbd>`</kbd>).

## 3. Install dependencies

```powershell
npm.cmd ci
```

This takes a few minutes. Warnings are normal. Errors are not — see [19-TROUBLESHOOTING.md](19-TROUBLESHOOTING.md).

## 4. Create the Supabase project

1. Sign in at https://supabase.com → **New project**.
2. Name it `ajix-crm`, choose a strong database password (**save it**), and pick a region close to you (for example *Middle East (Bahrain)* or *Europe (Frankfurt)*).
3. Wait until the project is ready.

### Find your credentials

- **Project Settings → API** (or **Connect**):
  - **Project URL** → `NEXT_PUBLIC_SUPABASE_URL`
  - **Publishable key** (or legacy *anon public*) → `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`
  - **Secret key** (or legacy *service_role*) → `SUPABASE_SERVICE_ROLE_KEY` — **never share this one**
- **Connect → Session pooler → URI** → `DATABASE_URL`. Replace `[YOUR-PASSWORD]` with the database password from step 4.2.

## 5. Create the environment file

```powershell
Copy-Item .env.example .env.local
code .env.local
```

Fill in at least:

```
NEXT_PUBLIC_APP_URL=http://localhost:3000
NEXT_PUBLIC_SUPABASE_URL=https://xxxx.supabase.co
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_...
SUPABASE_SERVICE_ROLE_KEY=sb_secret_...
DATABASE_URL=postgresql://postgres.xxxx:YOUR-PASSWORD@aws-0-....pooler.supabase.com:5432/postgres
```

Generate the two random secrets and paste them into `CRON_SECRET` and `INTEGRATION_ENCRYPTION_KEY`:

```powershell
node -e "console.log(require('crypto').randomBytes(24).toString('hex'))"
node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
```

Save the file, then check it:

```powershell
npm.cmd run env:check
```

Warnings about optional integrations (Resend, Meta) are fine.

## 6. Create the database (migrations)

```powershell
npm.cmd run db:migrate
```

This applies the 14 SQL files in `supabase/migrations`. It is safe to run again: already applied files are skipped.

*Alternative without the script:* open Supabase → **SQL Editor** and run each file from `supabase/migrations` in filename order.

## 7. Storage buckets

Nothing to do. The migrations create the private buckets `crm-files` and `org-branding` with their access policies. Check under Supabase → **Storage**: both must show **Private**.

## 8. Authentication settings (Supabase dashboard)

1. **Authentication → Sign In / Providers → Email:** enabled. Turn **off** "Allow new users to sign up" (AJIX CRM is invitation-only).
2. **Authentication → URL Configuration:**
   - Site URL: `http://localhost:3000`
   - Redirect URLs: add `http://localhost:3000/api/auth/callback` (later also your Vercel URL plus `/api/auth/callback`)
3. **Authentication → Multi-Factor:** TOTP enabled (the default).
4. Optional: **Authentication → Emails → SMTP Settings** to send auth emails from your own domain.

## 9. Create the first Super Admin

```powershell
npm.cmd run bootstrap:super-admin -- --email you@yourcompany.com --name "Your Name"
```

- If Supabase can send email, you receive an invitation. Set your password from it.
- Otherwise the script prints a **one-time link**. Open it in the browser to set your password.

On first sign-in you must set up two-factor authentication with an authenticator app (Google Authenticator, Microsoft Authenticator, 1Password, …).

## 10. Optional: demo data (development only)

```powershell
npm.cmd run db:seed -- --allow-remote
```

This creates 3 fictional organizations (Falcon Interiors, Oasis Realty, Nimbus IT) and 8 users. It prints a random password for all of them. `--allow-remote` is required because your database is in the cloud. **Never run this on the production project.** The script refuses when `APP_ENV=production`.

## 11. Start the app

```powershell
npm.cmd run dev
```

Open **http://localhost:3000**.

| Portal | Address | Sign in as |
| --- | --- | --- |
| Super Admin | http://localhost:3000/en/admin | the Super Admin from step 9 (or `admin@ajix.dev` with seed data) |
| Customer CRM | http://localhost:3000/en/app | an organization user (for example `owner@falcon.dev` with seed data) |
| Arabic | replace `/en/` with `/ar/` | |

Without seed data, create an organization in **Super Admin → Organizations → New organization**. The wizard shows the administrator's invitation link.

## 12. Run the tests

```powershell
npm.cmd run typecheck
npm.cmd run lint
npm.cmd test
```

The database tests (`npm.cmd run test:integration`) need a local PostgreSQL. See [17-TESTING-GUIDE.md](17-TESTING-GUIDE.md).

## 13. Production build

```powershell
npm.cmd run build
npm.cmd start
```

## 14. Push to GitHub

1. Create an **empty private** repository on https://github.com/new (no README).
2. Run:
   ```powershell
   git init
   git add .
   git commit -m "AJIX CRM v1.0.0"
   git branch -M main
   git remote add origin https://github.com/YOUR-USER/ajix-crm.git
   git push -u origin main
   ```

`.env.local` is ignored by git, so your secrets are not uploaded. Check with `git status` before committing.

## 15. Deploy to Vercel

See [16-DEPLOYMENT-GUIDE.md](16-DEPLOYMENT-GUIDE.md). In short:
1. Import the GitHub repository in Vercel.
2. Add the same environment variables, with `NEXT_PUBLIC_APP_URL` set to your Vercel URL and `APP_ENV=production`.
3. Deploy.
4. Add the Vercel URL to the Supabase redirect URLs.

## Optional: local Supabase (advanced, needs Docker Desktop)

```powershell
npx supabase start
```

Use the printed API URL, keys, and DB URL (`postgresql://postgres:postgres@127.0.0.1:54322/postgres`) in `.env.local`. Then run `npm.cmd run db:migrate` and `npm.cmd run db:seed` (no `--allow-remote` needed).
