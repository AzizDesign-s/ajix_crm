# 09 — Business Workflows

How each of the 20 core workflows is implemented. "DB test" means a passing test in `tests/integration/db-security.test.ts` against real PostgreSQL.

| # | Workflow | Where | Notes |
| --- | --- | --- | --- |
| 01 | Customer acquisition | Super Admin → Organizations → New (step 1) | Organization details are captured. There is no separate pre-sales pipeline for AJIX itself. |
| 02 | Organization provisioning | Provisioning wizard → `provision_organization` | Organization, settings, default roles, statuses, sources, pipeline, subscription (trial or active, price override), optional modules, administrator invitation. One transaction. The invite link is emailed if Resend is configured and always shown on screen. |
| 03 | Customer onboarding | `/accept-invite` → `accept_invitation` | New users set a password; existing users sign in. Seat limit checked. The administrator then configures Settings and invites the team (Team → Invite). |
| 04 | Manual lead creation | Leads → New | Zod validation, owner assignment (`leads.assign`), duplicate check on save. |
| 05 | Meta lead capture | `/api/webhooks/meta` | Signature check, idempotent event, Graph API fetch with the encrypted token, duplicate detection, failure logging. DB test for idempotency and page matching. **Needs Meta app setup** ([15](15-INTEGRATION-SETUP.md)). |
| 06 | Website lead capture | `/api/public/forms/{key}` | Origin allow-list, honeypot, rate limit, module and subscription checks. DB test. |
| 07 | Excel / CSV import | Leads, Contacts, Companies, Products → Import | Upload → column mapping (auto-suggested) → validation preview → duplicate mode (skip / create) → import → error CSV. Max 5,000 rows. |
| 08 | Duplicate review | Leads → Duplicates | Email or last-9-digit phone matches flagged by trigger. A reviewer chooses: "not a duplicate", "archive this record", or "merge into the match" (lead-to-lead only: fills empty fields on the match, moves activities, notes, files and tags, then soft-deletes the duplicate). Nothing is merged automatically. |
| 09 | Lead qualification | Lead detail | Calls, meetings, tasks and notes on the timeline. Status change to qualified or unqualified (with reason). |
| 10 | Lead conversion | Lead → Convert → `convert_lead` | Creates contact, optional company, optional deal in one transaction. Idempotent (second call returns the same result). Requires a contact. DB tests. |
| 11 | Deal progression | Pipeline board (drag) / stage control → `move_deal_stage` | Required fields per stage, stage history, probability, lost reason. Direct stage edits are blocked by trigger. DB test. |
| 12 | Quotation preparation | Quotations → New / builder | Products or free lines, discounts, VAT per tax category, totals mirrored client and server side. |
| 13 | Quotation approval | Submit → `decide_quotation` | Approval needed when the organization setting is on. Approvers need `quotations.approve`. **No self-approval.** Approved versions are locked. DB tests. |
| 14 | Quotation delivery | Detail → PDF / Email | Bilingual PDF. Email via Resend with the PDF attached (`mark_quotation_sent`). WhatsApp opens a `wa.me` link with the text — no API sending. |
| 15 | Quotation revision | Detail → Revise → `create_quotation_revision` | New version; the previous one is kept read-only. Customer response (accepted / rejected / changes requested) is recorded. |
| 16 | Deal closure | Stage won / lost | Won sets `won_at`. Lost requires a reason. Both feed reports. `reopen_deal` restores open status. |
| 17 | Subscription lifecycle | Super Admin subscription actions + `run_maintenance` | See [08](08-SUBSCRIPTION-AND-MODULES.md). DB tests for expired = read-only and suspended = no access. |
| 18 | Upgrade / downgrade | `change_package` now / at period end | Entitlements recalculated, no data deleted. DB test for module downgrade. |
| 19 | Temporary support access | Ticket → Request access → customer approves | Scoped, reasoned, max 72 h, revocable, audited, auto-expiry. DB tests. |
| 20 | Offboarding | Organization → Offboard → Purge | Offboarding blocks workspace access and sets a retention date (default 90 days). Customer data can be exported before offboarding (Settings → Data). After retention ends, Purge (`organizations.delete`, type the slug to confirm) deletes all tenant data and writes a platform audit entry `organization.purged`. |

## Automation

Triggers:
- `lead.created`, `lead.assigned`, `lead.status_changed`
- `deal.created`, `deal.stage_changed`
- `quotation.approved`
- `task.overdue`

Conditions: up to 10, using field / operator / value.

Actions:
- assign owner
- create task
- notify
- send email from template (queued job; needs Resend)
- update field (priority, score, status, probability)
- add tag

Safety: loop depth ≤ 3 and a per-workflow hourly limit. Every run is logged under Automation → Executions.
