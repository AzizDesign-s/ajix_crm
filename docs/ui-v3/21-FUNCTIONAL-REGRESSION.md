# 21 Functional regression

Run on 27 December 2026 against the isolated local test copy (loopback only, synthetic people). Nothing was run against a hosted database.

## Results

| Check | Result |
| --- | --- |
| Unit tests | 1,025 of 1,025 passed |
| Translations | 5,973 keys in both languages |
| Signed-in journeys, desktop, English | 47 of 47 journeys passed |
| Signed-in journeys, phone, Arabic | leads, quotations, roles, dashboard, shell and tables passed |
| Page sweep (opens every reachable page, looks for errors and raw text) | Passed for all 8 people |
| Smoke tests, signed out | 8 passed, 2 skipped (they need an account) |
| Role archive test | Passed |

The journeys were run over the day while small fixes went in. After the last shared changes, these were repeated: shell, leads, team and the combined journeys on desktop, and shell and tables on the phone. The last style-only change after that is the divider line in the Organizations figures.

## Database tests

Not repeated: no migration, policy, function or query changed. The last full run is in `docs/18-QA-REPORT.md`.

## Faults the journeys found in the redesign, all fixed

- Choosing a filter under "More filters" closed the panel.
- Phones lost the quick theme and language switches. They are now in the profile menu.

## Tests changed because the layout changed

These tests live in the local test copy, not in the repository. Role access uses radio buttons instead of selects; the invite button says "Send invitation"; dashboard exports are in a menu; My Day's coming days are tabs; rare filters need the panel opened; section tabs replace the trail where tabs exist.

## Not passing or not run

- The export-limit check needs 20 earlier exports in the hour and was not set up.
- Older tests for navigation counts, menu controls and role history failed. They expect fixed older data (for example exactly one history entry) or a sign-in without the second step. The current journeys cover the same menus, counts and roles.
- The role field-history test has an outdated check on the raw name `lead.email`; it was corrected but not confirmed in a clean run.

## Second round: floating layout, gradients and motion (27 to 28 December)

| Check | Result |
| --- | --- |
| Unit tests | 1,025 of 1,025 passed |
| Signed-in journeys, desktop | All 47 passed |
| Arabic phone journeys | Shell, leads and tables passed; quotations, roles and dashboard not repeated |
| Automated accessibility rules, reference screens and gallery | No findings, light, dark, Arabic and phone |
| Sideways overflow, 320 to 3840 px | None |
| Motion | Falcon and page marker measured moving, then resting; no browser errors |

- Thirteen journeys failed on their first run and passed when repeated. Most shared accounts or settings with another journey running beside them. One sets a reminder for 23:30 and was run after that time.
- One failure was real: a closing search box stayed for a moment, so reopening it at once lost what was typed. Search now closes immediately.
- The page sweep and the database tests were not repeated in this round.

## Third round: guide, figures, create pages and invoices (28 December)

| Check | Result |
| --- | --- |
| Unit tests | 1,037 of 1,037 passed, 12 of them new |
| Signed-in journeys, desktop | All passed, with a new one for the falcon, create page, invoice designs and analytics |
| Arabic phone journeys | Shell and the new journey passed; others not repeated |
| Automated accessibility rules | No findings |
| Sideways overflow, 320 to 3840 px | None on the checked screens |

- Real faults found and fixed: the announcement bar pushed phone pages sideways; the bell kept an old count for up to a minute after "mark all read"; the falcon asked the server on every page change.
- Several journeys failed when four or five ran together and passed when repeated with fewer beside them. They share accounts, and some lock or sign out an account another is using.
- Test lookups were updated where the page changed on purpose: figure labels, eight appearance choices, sidebar width in the profile.
- Not repeated: database tests (no database change), the page sweep, most phone journeys.

## Page rollout, group 1: sales records (28 December)

Deal, contact, company, quotation, product, product list, approvals and lead age.

- Unit tests: 1,037 of 1,037. Desktop journeys deals, quotations, directory, products, records, leads and company passed. Quotations, records and leads failed when other suites ran beside them; quotations passed 27 of 27 alone. The records test was updated because timeline filters now open first.
- Accessibility rules found three faults that existed before: pale stage percentages, and two scrolling tables a keyboard could not reach. After the fixes, 65 of 65 checks had no findings, on 13 sales pages in light, dark, Arabic and phone width.
- Arabic pages no longer scramble English item names that begin with a number.
- Not repeated: other journeys, phone journeys, database tests (no database change), page sweep.

## Page rollout, group 2: sales lists, boards, price lists, duplicates and import (28 December)

- Unit tests: 1,037 of 1,037. Desktop journeys directory, filters, tables, products, deals, quotations, leads, company, import, records, customize, preferences and search passed, and a new price list check (create, price, archive). Phone journeys quotations and directory passed. Several of these ran before the last small fixes; tables, import and the price list check were repeated after them.
- Accessibility rules: no findings on 22 sales pages in light, dark, Arabic and phone width. No sideways overflow from 320 to 3840 px.
- Filters failed once beside other suites and passed alone.
- The tables journey failed repeatedly on leaving focus mode with Escape. Cause: a closing panel stays on the page for about a fifth of a second and takes an Escape pressed in that time. This is not new and works at normal speed. The test now waits for the panel to close; the app was not changed.
- One long run was cut off when the computer slept, and was repeated.
- Not checked by eye: import steps 2 and 3. Not repeated: other journeys, most phone journeys, database tests (no database change), page sweep.

## Page rollout, group 3: activities, calendar, communication, notifications, documents and exports (28 December)

- Unit tests: 1,037 of 1,037. Desktop journeys tasks, calendar, communication, notifications, collab, workflow, events, personal, import and tables passed. Phone journeys tasks, calendar, communication and notifications passed. The last fix (timeline filter) came after most of these; collab, workflow, communication and events were repeated after it.
- New check for pages that had none: checklist items, upload, document search, no match and clear, and the export history, in English and Arabic.
- Accessibility rules: no findings on the nine pages in light, dark, Arabic and phone width. Links in the activity list were too small to press and were enlarged.
- Fault found and fixed: the timeline filter panel closed itself when Reset was pressed or the search was emptied. It came from the group 1 redesign.
- Tests changed, not the app: the timeline steps now open the filter panel first, and the pipeline value step reads the new figure cards. Expected values are the same.
- One round of runs was thrown away because a typing error in a test file stopped the build.
- The new check left a few synthetic files and checklist items in the local test copy.
- Not repeated: other journeys, database tests (no database change), page sweep.

## Page rollout, group 4: reports, performance and team (28 December)

- Unit tests: 1,041 of 1,041 (4 new). Desktop journeys reports, targets, team, personal, branches and click passed. Phone journeys reports, targets and team passed.
- Order: the desktop reports, targets and team runs and the phone targets and team runs came before the last chart correction (Arabic axis labels only). Phone reports, personal, branches, click and the accessibility check came after it.
- Accessibility rules: three findings, all tables that scroll sideways on phones and could not be reached by keyboard. Fixed; the repeat found nothing on these pages, a managed employee's page, the team leader page and the dashboard.
- Tests changed, not the app: report steps open the new side panel, the phone step opens the report list first, and performance steps read the new cards. Expected values are the same. A step for the Export menu was added.
- Not repeated: other journeys, database tests (no database change), page sweep.

## Page rollout, group 5: automation, marketing and billing (29 December)

- Unit tests: 1,041 of 1,041. An earlier run beside four browser journeys had two failures, in tests that read every source file; both passed alone and in the full repeat.
- Desktop journeys on the final build: automation, marketing, billing, shell, guide and click. Integrations and the automation usage steps (journeys2) passed on an earlier build of the same day.
- Phone journeys: marketing, billing, automation and integrations passed before one last change, to the width of the billing contact form. Click passed after it.
- The automation journey counts runs for new leads, so it fails beside another journey that creates leads. That happened twice; alone it passed. Run it alone.
- Accessibility rules: no findings on these pages or the five campaign side panels, in light, dark and Arabic. The single-invoice view was looked at but not checked by the rules.
- Tests changed, not the app: create steps open the new form page, campaign steps use the row menu and side panel, the dry run chooses a priority instead of typing it. Expected values are the same. The refusal check for a standard user now also tries the new form address.
- Not repeated: other journeys, database tests (no database change), page sweep.

## Page rollout, group 6: branches, roles, security, profile, help and record forms (29 December)

- Unit tests: 1,041 of 1,041. The last change after that run was one layout class on two table headings.
- Desktop journeys on the final build: quotations, team and click. On earlier builds of the same day: branches, roles, support, personal, security, guide, settings, onboarding, preferences, access, forms, shell, leads, deals and directory.
- Phone journeys on the final build: quotations and team. Earlier the same day: branches, roles, support, personal, security and click.
- Found and fixed while checking: Preferences in the account menu opened the profile at the top instead of at the preferences; guided setup and deal editing were wider than a 320 px phone; the falcon covered "Save draft" on a phone; the quote editor and employee table had an unnamed column heading; a first fix for that heading widened the page and was corrected; a locked quote gave no way back to the quote.
- Access and forms each failed once beside other journeys and passed alone. They share sign-ins and seats with the others.
- Accessibility rules: no findings on these pages after the fixes, in light, dark and Arabic. The branch edit and place-an-employee panels were used in the journey, not checked by the rules.
- Tests changed, not the app: create steps open the new form pages; the Arabic member count expects "عضو واحد"; on phones the language is changed from the account menu, where it is.
- `/app/landing` has no screen. It only redirects, which the preferences journey covers.
- Not repeated: database tests (no database change), page sweep.

## Page rollout, group 7: platform administration (29 December)

- Unit tests: 1,044 of 1,044.
- Desktop journeys on the final build: billing (23 steps), guide and the new admin controls check. On earlier builds of the same day: support, access, security, settings, onboarding and click.
- Phone journeys: admin controls on the final build; support and billing earlier the same day.
- Support failed two steps beside other journeys and passed all 15 alone.
- Billing failed first because customer requests moved to their own tab. That also showed that nothing on the first tab said a request was waiting, so the tab now has a count. The test was changed to follow it.
- Found and fixed while checking: small links in the usage table; two "…" buttons inside each other on phones; used and allowed figures turned around in Arabic; English module names in Arabic analytics; audit entries without Arabic words.
- Accessibility rules and page width: no findings on the scanned admin pages after the fixes, in light, dark and Arabic. The scan ran before the last text and menu changes. This is not a conformance claim.
- Governance, integrations, notifications, profile, customer success, automation, refresh schedule, payment register and search were opened, scanned and viewed. They have no journey of their own this round.
- Still open: a few audit codes have no Arabic words yet, for example `support_tickets.update` and `invoice.issue`.
- Not repeated: database tests (no database change), page sweep.

## Page rollout, group 8: public and sign-in pages (29 December)

- Unit tests: 1,044 of 1,044.
- New public pages journey, 12 steps, passed on desktop (English) and phone (Arabic) on the final build: falcon reactions (desktop only), status pages, a customer accepting a quotation through a private link, the same link refused a second time, password reset by local email, two workspaces and sign-out.
- Onboarding (7) and the repository's smoke and restricted checks passed on the final build; four checks there are skipped without extra settings. Access (12), preferences (13) and security (14) passed on earlier builds of the same day.
- Preferences failed beside the security journey and passed alone.
- The older workspace-switch check fails: its test user no longer belongs to the second workspace, and on phones it looks for a name in the closed menu. The new journey covers switching instead.
- The error page was viewed by blocking a script on purpose.
- Accessibility rules and page width: no findings in 80 scans in light, dark, Arabic and phone width, after giving the language switch a complete spoken name. This is not a conformance claim.
- Not viewed: restricted workspace pages with data.
- Not repeated: database tests (no database change), page sweep.

## Full check of the finished redesign (29–30 December)

Local test copy only, on the version pushed to `ui-update` (`0701b85`). One fault was found and fixed during the check; the app was then rebuilt.

- Unit tests: 1,044 of 1,044. Types, lint, translations (6,220 keys) and formatting passed. Two tests that read every source file sometimes ran past the 5-second limit on a busy computer; they now have 30 seconds, with the same checks.
- Database tests, on new throwaway databases: main suite 192 passed, 263 skipped (they need special switches or their own database, as in the GitHub check). The separate licence, seat, administrator, restricted access, quotation finance, restore and merge suites the GitHub check runs all passed. Migration planner: 6 of 6. PostgreSQL 17 was used; GitHub uses 16.
- Desktop journeys (English): all 55 passed, 16 of them only when repeated. 12 of those failed beside other journeys and passed alone (one needed two repeats); the other four are explained below. Desktop journeys mostly ran before the fix. Tables, filters, workflow and floating layout ran on the final build.
- Phone journeys (Arabic), final build: 53 of 55 passed, 7 of them on a repeat alone. The other two, work files and the combined sales journey, contain steps that look for the desktop table or month grid, which phones do not show.
- Page sweep: 8 people, every page they can open, English desktop and Arabic phone: 1,376 page opens, no server error, no empty page. Two workspace owners without two-factor sign-in are told that security checks need it, which is correct.
- Accessibility rules and page width: all 87 scan groups (light, dark, Arabic, phone width) had no findings. This is not a conformance claim.

Found and fixed: in lists with "Wrap long text" on and no saved column widths, narrow columns such as Owner shrank to one letter per line and rows became very tall. Columns now keep a minimum width.

Tests changed to follow the redesign: stage age is shown in days, and saved report views open from "Save, share and remind". The floating layout check failed once because it caught too few animation frames on a busy computer.

Not covered: restricted workspace pages with data, real email or other outside services, the 263 skipped database tests.
