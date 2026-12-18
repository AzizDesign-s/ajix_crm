# 02 — Product Requirements (as implemented)

This document lists the requirements the code implements. Status per item is in [20-FEATURE-COMPLETION-REPORT.md](20-FEATURE-COMPLETION-REPORT.md).

## Tenancy and access

- Every tenant table has `organization_id`. Composite foreign keys `(organization_id, id)` make cross-tenant references impossible at the database level.
- Row-level security (RLS) is enabled on every table in `public`. The browser only ever holds the publishable key.
- Access level per organization:
  - `write` — active organization with a trialing, active, or grace subscription.
  - `read` — subscription expired: data stays readable, all writes are blocked.
  - `none` — the organization is suspended, archived, or offboarding, or the membership is deactivated.
- Permissions are `module.action` keys. Each permission has a scope: `own`, `team`, or `all`.
- Field-level rules can hide fields or make them read-only, per role.
- Platform staff cannot read customer CRM data unless the customer approves a time-limited, module-scoped support-access grant.

## CRM

- Leads have configurable statuses and sources, owner assignment, scoring, priority, UTM data, tags, notes, activities, attachments, and a timeline.
- Duplicate detection matches on email and on the last 9 digits of the phone number. Duplicates are never merged automatically. A user with permission resolves each one.
- Lead conversion is idempotent and runs in one transaction. It creates a contact, an optional company, and an optional deal.
- Deals move through configurable pipelines. A stage can require fields. Lost deals need a reason. Won and lost deals can be reopened.
- Products and services have SKU, unit, price, and tax category (standard, zero-rated, exempt, out of scope).
- Quotations:
  - Line items, document discount, and VAT. Totals are computed in PostgreSQL NUMERIC and mirrored in TypeScript BigInt.
  - Internal approval with no self-approval. Approved versions are immutable.
  - Revisions are created as new versions.
  - Bilingual PDF, email delivery with the PDF attached, and recording of the customer's response.
- Activities and tasks support recurrence, a calendar view, and overdue highlighting.
- Communication covers email templates, sending email to records through Resend, an email log, and WhatsApp links.
- Reports: ten predefined reports with date filters, CSV export, and saved views.
- Imports: CSV and XLSX up to 5,000 rows, column mapping, validation preview, duplicate handling, and a downloadable error report.
- Exports: CSV with protection against formula injection. Every export is audit logged.

## Platform

- Packages are versioned. A published version can never be changed.
- Organization provisioning wizard: organization details, package, trial or paid, price override, optional modules, and the administrator invitation.
- Subscription lifecycle actions: new subscription, trial, activate, renew, change package (now or at period end), update limits, suspend, reactivate, expire, and cancel. All transitions are recorded in history.
- Manual billing: invoices with lines, issue, void, payments, and credits. Invoice numbers are sequential. PDF download.
- Support desk with tickets, internal notes, and support-access requests.
- Analytics: 12-month trends, module adoption, engagement, churn-risk list, and CSV export.
- Audit log is append-only. Database triggers write audit entries for sensitive tables.

## Non-functional

- English and Arabic with full RTL. 953 message keys in parity, checked by `scripts/check-i18n.mjs`.
- Responsive layout. Tables turn into cards on mobile.
- Security headers and a nonce-based CSP. Rate limiting on public endpoints.
