# 22 — Production Readiness

## Ready

- Tenant isolation, permissions, and subscription enforcement in PostgreSQL. Automated tests pass on PostgreSQL 16.
- Production build, strict typecheck, lint, formatting, and `npm audit` (0 known vulnerabilities, with a `uuid` override for exceljs).
- Secrets only on the server, encrypted integration tokens, security headers, CSP with nonce, rate limiting.
- No fixed passwords. The dev seed is blocked in production.

## Must do before going live

1. **Run a full manual acceptance pass on a real Supabase project** (checklist in [17](17-TESTING-GUIDE.md)). The build environment had no Supabase API, so Supabase-specific behaviour was not exercised end to end:
   - PostgREST embedded selects
   - Auth emails
   - MFA enrolment
   - Storage uploads
   - The migrations themselves on hosted Supabase
2. Replace the DEV SAMPLE package prices with real prices. Set the platform `identity` setting (company name, TRN, support email), which appears on invoice PDFs.
3. Configure Auth: disable sign-ups, set the redirect URLs, and set up SMTP.
4. Configure Resend with a verified domain.
5. Set `APP_ENV=production` and `CRON_SECRET`. Decide the cron frequency (Pro plan or an external scheduler).
6. Enable Supabase backups / PITR and test a restore.
7. Write privacy policy, terms, and data-processing documents. Seek legal review for UAE PDPL and GDPR obligations if relevant. **No compliance certification is claimed.**
8. Set up monitoring: Vercel logs, Supabase logs, an uptime check on `/api/health`.

## Known limitations

| Area | Limitation |
| --- | --- |
| Field-level security | App layer only (ADR-05) |
| Types | No generated Supabase types in app code (ADR-06) |
| Unknown URLs | The not-found page is returned with HTTP 200 (Next.js streaming with the async locale layout). The page is `noindex`. |
| Platform settings / feature flags | Stored and editable; only `identity` is consumed (invoice PDFs). Maintenance mode, session timeout and similar settings have no effect yet |
| Platform roles | Fixed set, editable only through migrations |
| Rate limiting | In-memory fallback without the service role (per instance) |
| Uploads | No antivirus scanning |
| Billing | Manual; no gateway, no automatic dunning emails |
| Email | Outbound only; no inbound sync |
| WhatsApp | Links only |
| Scale | Lists are paginated server-side. Reports and dashboards aggregate in SQL. Very large tenants (>1M rows) have not been load tested. |
| Accessibility | Built with labels, focus states, and keyboard-operable components. **No formal WCAG audit** has been performed. |
