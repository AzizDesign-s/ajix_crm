# Super Admin V2: isolated provider verification

This is an operator checklist, not an integration or a script. Following the offline checks sends nothing. Do not run a provider or scheduler step until its test environment and external effects are explicitly approved. Never use production/general credentials, real customer records, or personal email addresses. Do not add secrets to source, command history, screenshots, or QA reports.

## 1. Offline baseline (no providers)

- Run `npm.cmd test -- --run tests/unit/resend-provider-boundary.test.ts tests/unit/platform-automation-schedule.test.ts tests/unit/payment-reconciliation.test.ts tests/unit/payment-reconciliation-confirmation.test.ts` if the package test command runs Vitest; otherwise use `npx.cmd --no-install vitest run` with those same paths.
- The mocked tests cover missing sender configuration, provider errors, and repeat worker claims reusing the same provider idempotency key. They cannot prove real provider acceptance, delivery, or deduplication.
- Check database and storage project references first. If any reference, credentials, or data origin is uncertain, stop. An app environment flag alone does not isolate a deployment.

## 2. Scheduler-only check (email remains off)

- Minimum private setup: a disposable Supabase project with matching isolated service-role credentials, applied reviewed migrations, dedicated staging/local app, and a dedicated `CRON_SECRET` in a secret store. Leave both `RESEND_API_KEY` and `EMAIL_FROM` unset. Confirm the worker has no outbound provider configuration in that process.
- First run the manual subscription automation **Run preview** for a known test draft. Check its count against seeded fixture dates, confirm its audit entry, and verify no job or notification was queued. This is the dry run, not the actual scheduler.
- Before any internal worker tick, capture an approved fixture baseline of jobs, subscriptions, invoices, support access and worker runs. Do not use an environment shared with other teams or a production schedule.
- From a private localhost/staging session, check that a missing or invalid bearer gets HTTP 401 when the cron route is configured (503 when cron or the service role is not configured). For the separately authorized internal run only, make one POST to `/api/cron/maintenance` with the dedicated bearer injected from the secret store. Never copy the bearer to a report.
- This route is **not dry-run**: it can transition fixture subscriptions/invoices, expire test support access, evaluate rules, and claim jobs. Check the returned maintenance/automation/jobs summaries and worker completion signal, expected fixture changes only, and no outbound email. A 200 by itself is not success. Record redacted run ID and outcome. Real Vercel scheduler delivery is a separate staging-only check, not proved by manual invocation.

## 3. Email provider verification (dedicated sandbox only)

- Minimum private setup: isolated Supabase/app from step 2, a dedicated non-production Resend project or account with a scoped sending key, an approved test sender, and one provider test recipient or dedicated mail sink controlled by the team. Confirm the test sender/recipient combination and expected outcomes in the sandbox before proceeding. No production key or real mailbox.
- The worker has **no enforced recipient allowlist**. Use an otherwise empty disposable project or stop. Disable automatic cron during this test, remove unrelated pending jobs, and ensure only one synthetic lead with the approved sink address and one synthetic template/job are eligible. Check the job's tenant, template, and resolved recipient before setting the keys. Do not generate an invitation to a real address.
- Run one explicitly authorized fixture job, then compare worker completion, app email log, provider response and sink. Record only status and non-secret IDs. An API message ID proves provider acceptance, not mailbox delivery. Check sink receipt separately if supported.
- If approved, verify a repeat with the *same* test job ID within the provider's documented idempotency window and identical payload. Expect one provider message for that key; do not retry against a real address or assume permanent exactly-once delivery. If safe controlled re-claim is unavailable, record deduplication as unverified rather than resetting a live job.
- Disable and revoke temporary test credentials when finished and redact test logs. Do not enable any production provider on the strength of mock tests.

## 4. Bank feed readiness (no selected provider)

AJIX currently accepts manual statement data for reconciliation; there is no provider-specific bank feed proved by that flow. A provider must be selected and its official sandbox contract reviewed before external feed testing.

Minimum private setup: named bank/aggregator, official sandbox documentation and base URL, isolated test account/statement fixtures, read-only or transaction-list scopes, dedicated sandbox credentials and any sandbox callback registration. No real bank login details, account numbers, customer records, payment initiation, or real movement of funds.

For the selected provider, record how its account/transaction IDs map to AJIX source and statement line identifiers; currency, amount units, dates/timezones, booked versus pending status, reversals, duplicate/replay semantics, pagination/cursors, and partial failures. Define authentication and, if applicable, webhook verification/replay safeguards directly from its contract. Review the mapping with fixture cases for exact, none, ambiguous, duplicate, reversed, malformed, and wrong-account entries. Only then approve any addition for preview-only ingestion and keep reconciliation confirmations separate. Use synthetic receipts and compare internal statuses; do not claim bank-feed verification from manual reconciliation.

## Completion bar

Record offline test results independently from real provider verification. Mark each of scheduler trigger, email acceptance, email delivery, duplicate suppression, and bank feed as passed, failed, blocked, or not applicable with redacted evidence. If the minimum isolation or access is missing, leave that check blocked rather than reusing any production credential.
