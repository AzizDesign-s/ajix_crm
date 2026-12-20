# Super Admin V2 · Sprints 0–1 foundation

Baseline: `8f12a772952f2015a6b2f9c17308322f045f96e7` on `super-admin-v2`. This is an internal Super Admin roadmap, not the CRM public release version. Production and hosted QA are not implied.

## Component rules

- Keep the accepted Overview and the AJIX Settings layout. Settings is not an Optimus clone.
- Extend `OptimusTable`, `AdminListToolbar`, `AdminListPagination`, `OptimusCreateFrame`, `OptimusField` and existing input/button/feedback primitives. Use props/slots for per-workflow differences. Do not fork styles by module.
- Reference reviewed: Optimus Megatron `app/layout.tsx` (Inter), `app/globals.css` (32 px H1, 15 px body, 11 px uppercase labels, 8/12/16/24 px radius), `src/components/shared/data-table/data-table.tsx` (14 px cells, 16/12 px insets), `src/components/ui/input.tsx` (40 px input), `src/components/ui/button.tsx` (40 px default button, short feedback motion), and `src/components/dashboard/greeting-banner.tsx` (decorative Framer Motion).
- Keep existing CSS-driven short interactions and reduced-motion fallbacks. Use a shared animation primitive only if a later approved view needs coordinated presence/gestures; no extra animation dependency was added for simple row transitions.
- Retain IBM Plex Sans Arabic plus existing RTL. Use logical padding, and don't force Latin tracking on Arabic labels.
- Before promoting shared UI changes, compare English and Arabic in dark/light, mouse and keyboard, and at 390 px and desktop width. Covers loading, empty/error and reduced motion; do not claim visual parity based solely on compile.

## Access boundaries

| Persona | Page and server action expectation | Audit CSV |
| --- | --- | --- |
| Anonymous | Sign-in/denied before staff data | Denied |
| Customer workspace administrator, no platform role | No platform access | Denied |
| Invited, suspended or deactivated staff | No platform access | Denied |
| Active staff, required MFA not satisfied | MFA/denied even with platform-wide capability | Denied |
| Active staff with only audit.read | Authorized scoped audit reads | Denied without settings.manage |
| Active staff authorized for export | Audit screen and bounded export | Organization filter also requires organizations.read |
| Active Super Admin | Existing exact capability/umbrella policy remains | Existing authentication, export scope, and bounded output still apply |

Platform admission uses a single decision based on the verified server session. The access decision is **not** an alternative to permission checks or RLS. Keep app route, action, CSV, RPC, storage, and worker boundaries separate. No privileges or RLS policies change in this pass. Explicit concurrent last-admin and provider session-revocation checks remain deferred to the next role lifecycle slice, not claimed verified.

## Audit contract

One parser handles screen and CSV filters. Invalid dates, ambiguous repeated audit filters, and invalid explicit scope/actor/organization values do not run an unintended broader query. CSV stays private, newest 100, and explicitly includes only approved projections. No new event producers, schema changes, raw event payload access, or historical rewrites.

## Reproducible QA gate

1. Use a clean checkout of this baseline and the existing lockfile. Install with `npm ci` and run `node scripts/check-i18n.mjs`, `npm run typecheck`, `npm run lint`, `npm run format:check`, `npm run test:unit` and `npm run build`.
2. Run the existing DB suite against disposable PostgreSQL only. Follow the [testing guide](17-TESTING-GUIDE.md) and the CI workflow. Use synthetic orgs, role fixtures and invoice drafts; no production recipients, payments, auth users, deployments or secrets.
3. Record authenticated browser smoke separately from public smoke. Provide disposable roles via the existing opt-in local Super Admin test configuration; never commit authentication state. Exercise the menu, filters, Audit list and CSV, and English/Arabic/reduced motion. Do not treat a skipped auth suite as verified.
4. Establish a measured cold/warm route baseline, rather than guessing a budget: Dashboard, Organizations, Audit at 25 and 100 list rows. Record TTFB, interactive latency, transferred JS and focus/scroll behavior on the same seeded fixture.

Next: Organizations and Billing pilot only after prior gates are satisfied. Do not use this document as deployment authorization.
