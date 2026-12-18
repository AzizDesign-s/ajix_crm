# AJIX CRM v1.0.0 · Sprint 1 review and handoff

**Outcome:** The updated source builds and the cloud checks listed below passed. Sprint 1 is ready for your review. Local signed-in acceptance passed with dummy accounts; acceptance on your hosted Supabase project remains open, so this is not a production sign-off or a claim that all Phase 1 modules are verified.

## Design and usability

- **Sign-in:** Replaced the decorative card grid with a clearer brand panel and sales journey. The form has a stronger heading, larger controls, and a compact layout on phones.
- **English, Arabic and theme:** Added language and light/dark controls to the auth pages. Switching language keeps the return destination and sets the correct writing direction. The existing theme provider continues to persist the choice.
- **Workspace and Super Admin:** Updated shared colors, navigation, header spacing, record tables, and dashboard cards. The sales pipeline and MRR cards have a distinct visual priority. Mobile users can reach Quick Create, and the organization name stays visible in the mobile drawer even if the desktop sidebar is collapsed.
- **Accessibility:** Improved muted text contrast, responsive action sizing, and label/help associations on shared forms. The original keyboard navigation, reduced-motion styles and auth boundaries remain in place.
- **Previews:** The two login images are renders of the app. The Customer and Super Admin images are actual signed-in renders with fictional seed data. No preview-only route is in the ZIP.

## Fixes

1. **Automation translations:** Seven dotted translation keys were represented as literal JSON property names. The translation library expects nested objects, and the browser reported invalid keys. Converted both languages to nested objects without changing event identifiers or their lookup paths, and added validation to the locale check.
2. **Form labels and error messages:** Labels now use the control’s actual ID, and error states no longer reference help text that is hidden.
3. **Mobile shell:** Desktop collapse state no longer hides the workspace organization name in the mobile drawer. Quick Create is available on phones.
4. **Browser test startup:** Playwright explicitly binds its local production server to loopback and accepts an optional existing Chromium executable. The default Playwright-managed browser still works in supported environments.

5. **Dashboard chart labels:** Widened currency axes to stop AED labels being clipped. Visually verified the AED labels were no longer clipped in the signed-in desktop capture.

## Verification

| Check | Result |
| --- | --- |
| Dependency install from the supplied npm lockfile | Passed with `npm ci --ignore-scripts`; no dependency changes |
| TypeScript | Passed |
| ESLint | No errors; two existing React Compiler compatibility warnings for TanStack Table and React Hook Form |
| Prettier | Passed |
| Locale dictionary structure and parity | Passed; 953 leaf keys per language |
| Unit tests | 22 passed across 4 files |
| PostgreSQL 16.16 with the project’s Supabase schema stub | All 14 migrations and the fictional seed applied; 31 integration tests passed |
| Next.js optimized build | Passed |
| Chromium production browser checks | 12 passed on desktop and mobile, including EN/AR sign-in screens, RTL, theme switching, password visibility, protected-route redirects, response headers and unauthenticated cron rejection |
| Dummy account acceptance on disposable local Supabase Auth and PostgreSQL | Both accounts signed in; 34 distinct screens opened; lead creation and customer/Admin separation passed |

**Not verified:** your hosted Supabase deployment, MFA enforcement or enrollment, recovery and invitation email delivery, real uploads, external integrations and mutations in every module. Local Auth used disposable accounts and local storage schema stubs; it did not send email or touch your production data. No production data, migrations, or deployments were touched. No Sprint 2 work was started.

## Run it on Windows

1. Extract the ZIP into a **new folder** and open the extracted project in VS Code. Do not overwrite your original checkout until you review it.
2. Open a VS Code terminal and run:

   ```powershell
   npm.cmd ci
   Copy-Item .env.example .env.local
   ```

3. In `.env.local`, enter **test-project** values as described in `docs/14-SUPABASE-SETUP.md`. Keep server-side keys out of chat and source control. The example file intentionally has no real credentials.
4. For a fresh disposable project only, follow the migration and first-admin steps in `docs/13-INSTALLATION-GUIDE.md`. Do not point setup commands at production.
5. Run `npm.cmd run env:check`, then `npm.cmd run dev`. Open **http://localhost:3000/en/login** or **http://localhost:3000/ar/login**. The development server reports its port if 3000 is already in use.

Approve Sprint 1 only after reviewing the UI and completing a signed-in acceptance pass on a disposable Supabase project.

## Signed-in route results

Local stack: Supabase Auth v2.200.0, PostgREST 16.5 and PostgreSQL 16.16. Both users authenticated through the actual CRM form. The customer created and reopened a test lead and was denied Super Admin access as intended. Loading a page does not certify every action on it.

### Customer workspace (20 screens passed)

- `/en/app` — Good to see you, Layla (HTTP 200)
- `/en/app/leads` — Leads (HTTP 200)
- `/en/app/contacts` — Contacts (HTTP 200)
- `/en/app/companies` — Companies (HTTP 200)
- `/en/app/deals` — Deals (HTTP 200)
- `/en/app/deals/board` — Pipeline (HTTP 200)
- `/en/app/quotations` — Quotations (HTTP 200)
- `/en/app/products` — Products & Services (HTTP 200)
- `/en/app/activities` — Activities & Tasks (HTTP 200)
- `/en/app/calendar` — Calendar (HTTP 200)
- `/en/app/communication` — Communication (HTTP 200)
- `/en/app/marketing` — Lead capture (HTTP 200)
- `/en/app/automation` — Workflow automation (HTTP 200)
- `/en/app/reports` — Reports & Analytics (HTTP 200)
- `/en/app/team` — Team (HTTP 200)
- `/en/app/roles` — Roles & Permissions (HTTP 200)
- `/en/app/settings` — Settings (HTTP 200)
- `/en/app/support` — Help & Support (HTTP 200)
- `/ar/app/leads` — العملاء المحتملون (HTTP 200)
- `/ar/app` — سعيد برؤيتك، Layla (HTTP 200)

### Super Admin (14 screens passed)

- `/en/admin` — Platform overview (HTTP 200)
- `/en/admin/organizations` — Organizations (HTTP 200)
- `/en/admin/packages` — Packages & Pricing (HTTP 200)
- `/en/admin/subscriptions` — Subscriptions (HTTP 200)
- `/en/admin/modules` — Modules (HTTP 200)
- `/en/admin/billing` — Billing & Invoices (HTTP 200)
- `/en/admin/users` — Platform Users (HTTP 200)
- `/en/admin/analytics` — Analytics (HTTP 200)
- `/en/admin/integrations` — Integrations (HTTP 200)
- `/en/admin/support` — Customer Support (HTTP 200)
- `/en/admin/announcements` — Announcements (HTTP 200)
- `/en/admin/audit` — Audit & Security (HTTP 200)
- `/en/admin/settings` — Platform Settings (HTTP 200)
- `/en/admin/roles` — Platform Roles (HTTP 200)

