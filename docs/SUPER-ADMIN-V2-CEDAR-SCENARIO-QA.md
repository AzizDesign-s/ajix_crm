# Super Admin V2: Cedar scenario QA

**Result:** Local acceptance pass completed with UI fixes recorded. This was not production or provider acceptance.

## Review links

- [Cedar Organization and demo onboarding tasks](http://localhost:3000/en/admin/organizations/8ea00cd0-1cd1-4413-847e-5cf0637213fe)
- [Cedar draft invoice](http://localhost:3000/en/admin/billing/255f5536-d3c8-4264-8548-e680a9c99028)

The persistent additions to the existing, explicitly marked QA workspace are three unassigned onboarding tasks and one unsent draft invoice. No real-account settings were used for scenario mutations. Temporary browser identities were removed by the test runner. Issuance, partial payment, support replies, and further onboarding changes ran in rollback-only transactions.

## Scenarios and evidence

| User scenario | Verified result |
| --- | --- |
| Admin reviews a workspace and assigns/completes a task | Tasks displayed in Edge; assignment and completion persisted transactionally and were rolled back. Handover refused without an active owner. |
| Finance reviews a discounted, taxable invoice | AED 1,200 subtotal − AED 100 discount + AED 55 VAT = AED 1,155. Draft rejected payment. Simulated AED 500 payment moved it to partially paid with AED 655 due; AED 656 overpayment was rejected. Date-range reporting changed by the exact invoiced and collected amounts. Invoice returned to draft with zero payments recorded. |
| Support agent responds to a customer | Internal note did not count toward first response. First public reply set the timestamp and moved the ticket to Waiting on Customer. Second reply preserved the first timestamp. No reply was sent to an actual customer. |
| Admin previews a module entitlement change | Revoke preview returned the expected entitlement state and left entitlements unchanged. |
| Limited staff reads onboarding | Workspace and tasks visible; edit controls and billing navigation absent. Direct billing route redirected to Unauthorized, CSV returned 403. |
| Signed-out user visits protected screens | 36 HTTP probes across login, protected routes and exports passed; English/Arabic were localized and the export returned no data. |
| Admin navigates a populated interface | 26 signed-in desktop routes rendered; 14 warm/mobile visits and diagnostic reruns rendered. This checks page loads and selected fixture markers, not every action on each screen. |

## Findings for the UI pass

1. **Reproduced, narrow screen:** Cedar invoice detail expands the document by 116 px at a 390 px viewport. The line-items grid and table should scroll within their own boundary. The sampled dashboards, Arabic Organizations and Arabic Support fit.
2. **Reproduced, accessibility/localization:** Screen-reader labels for the password visibility toggle remain English on Arabic login. The 320 px sign-in screens fit and have usable keyboard navigation.
3. **Source findings to verify during the UI pass:** Shared dialog/sheet close labels are English-only; sortable table headers do not expose sort direction using `aria-sort`.

## Timing and scope

On this Windows development server, authenticated warm dashboard/Organizations/Billing/Analytics navigation reached the first page heading in about 1.28–2.10 s. Usage & Limits was 11.30 s on the first visit, then 1.23–1.73 s warm. These are local observations, not Core Web Vitals, production benchmarks, or load tests.

Provider scheduler trigger, delivery, bank-feed and hosted backup/restore remain deferred. No GitHub push, deployment, provider notification, or movement of funds occurred.


## UI regression retest

- The Cedar invoice document no longer scrolls horizontally at 320 or 390 px in English or Arabic. The line-item table remains individually scrollable and keyboard-focusable.
- Isolated Edge verified localized Arabic Close labels in the main navigation sheet and invoice dialog, plus the password toggle's Arabic label and pressed state. The invoice dialog was closed without changing the draft.
- On the Billing table, Due Date announces ascending order; Balance Due and Issue Date announce descending order. Only one header declares the active sort.
- Five signed-in local production-mode Usage & Limits requests returned 200: 1.39 s for the first complete response and 393–474 ms warm. The 11.3 s development first load did not reproduce. This is HTTP response timing on localhost, not a browser-paint metric or production SLA. No Usage query was changed.
- Type checks, 200 unit tests, 971 matching translation keys, and the fresh local production build passed. No GitHub, production, or provider changes.

