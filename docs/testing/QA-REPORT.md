# AJIX CRM: QA report from three logins

First round: 30 December 2026, version `052ce36`, made-up data on the local test copy.
The last column says what was changed afterwards on the local branch `testing`. The first columns keep the original finding.

**46 points: 9 high, 23 medium, 14 low.** No page crashed and no server error appeared. **All 46 have been worked on.** See "Second round" below for what was checked and what was not.

- High: stops or misleads someone in daily work.
- Medium: slows people down or confuses them.
- Low: polish.

## Super Admin

| No. | Level | Where | What happens | What to improve | What was done |
| --- | --- | --- | --- | --- | --- |
| S1 | High | Support | New customer tickets and customer replies send no notification to AJIX staff. An urgent ticket is seen only if someone opens the Support page. | Notify support staff in the app for each new ticket and customer reply. | Support staff get a notice for each new customer ticket and each reply. |
| S2 | High | Suspended or cancelled customer | The customer sees only "Please contact AJIX to renew" and Sign out. No phone, email, link or invoice, and they cannot open a ticket. | Show the contact details, the unpaid invoice and a "Contact AJIX" form. | The closed page names the workspace, says why and since when, lists unpaid invoices and has a "Contact AJIX" box that reaches Support. |
| S3 | High | Organizations, Dashboard | Suspended, expired and cancelled customers still count as "Active" (12 of 12, 100%). Each row shows a green Active next to a red Suspended. | Show one clear customer status and count only customers who can use the CRM. | One status per customer. The top card counts only customers who can use the CRM. |
| S4 | Medium | Billing & Invoices | Search works by invoice number only. Searching a customer's name finds nothing. | Search by customer name too. | Search finds invoices by number or customer name. |
| S5 | Medium | Support | Search does not find tickets by customer name. | Search by customer name too. | Search finds tickets by customer name. |
| S6 | Medium | Support ticket | A ticket has no link to the customer's page, subscription or invoices. I had to leave the ticket and search. | Add a customer card with links beside the ticket. | A customer card on the ticket shows status, contact, plan and unpaid amount, with links. |
| S7 | Medium | Support list | Urgent tickets are not on top; the list is sorted by last update. | Put urgent and waiting tickets first. | Tickets waiting for AJIX come first, most urgent on top. |
| S8 | Medium | Dashboard | "Recent administrative actions" shows system codes such as invoice.saved and organizations.insert, without the customer or the person. Same in Arabic. | Write it in plain words: who did what, for which customer. | Plain words, with the customer and the person. |
| S9 | Medium | Subscription page | A suspended customer has two similar buttons, Activate and Reactivate, with no explanation. An expired one has five. | Show one main button for the situation and explain the others. | One main button for the situation, a sentence for every other, and access-stopping actions in a closed section. |
| S10 | Medium | Dashboard, Support | Ticket counts differ: 8 open on the dashboard, 9 active in Support, because "Waiting on customer" is counted differently. | Use one definition everywhere. | "Open" now means open or in progress everywhere; tickets waiting on the customer are separate. |
| S11 | Medium | Announcements | The form has one title and one message, so Arabic customers read English. | Add Arabic title and message. | Optional Arabic title and message. Arabic readers see them; without them they still see the English text. |
| S12 | Low | Record payment | The amount box is empty. I had to copy the balance by hand. | Fill in the remaining balance. | The remaining balance and today's date are filled in. |
| S13 | Low | Analytics | Module adoption shows 12 of 12 for every module. It counts "switched on", not "used". | Show real use per module. | Counts customers who added something with the module in the last 30 days. |
| S14 | Low | Audit & Security | More than 81,000 rows, mostly automatic setup lines such as "Role permissions added". Real actions are hard to find. | Hide automatic setup lines by default. | Automatic lines are hidden, with a "Show them" link. Nothing is deleted. |
| S15 | Low | Invoices list | The invoice number breaks over three lines, so few invoices fit on the screen. | Keep the number on one line. | The number stays on one line. |
| S16 | Low | Expired or cancelled customer | The list still shows a future "Period ends" date. | Show the date it ended. | Shows "Ended on" or "Cancelled on" with the real date. |

## Organization admin

| No. | Level | Where | What happens | What to improve | What was done |
| --- | --- | --- | --- | --- | --- |
| O1 | High | Quotation page | On a laptop screen (1366 wide) the Line total column is cut off, with no sign that it scrolls. The approver cannot read the line totals. | Make all columns fit. | All columns fit at 1366 wide; on phones each line is a card. |
| O2 | High | Expired customer | An expired customer can open a ticket but cannot reply on it: "You cannot reply to or reopen this ticket". | Always allow support replies. | A read-only customer can open tickets and reply. |
| O3 | Medium | Notifications | Approval notices stay unread after the quotation is decided: 24 unread, only 3 still waiting. | Clear the notice when the request is decided. | The notice is cleared when the request is decided. |
| O4 | Medium | Team | The workload box counts only the type "Task". Late calls, meetings and follow-ups are left out, so a person with late calls can show 0 overdue. | Count every activity type. | Counts tasks, calls, meetings and follow-ups. |
| O5 | Medium | Dashboard | The page says "Organization records", but Overdue tasks and Upcoming count only my own work. | Add "Mine" or "Everyone" to each card. | Every number card says "Mine" or "Everyone". |
| O6 | Medium | Dashboard | Very long: up to 22 number cards before the first chart, about 6 screens in total. A new customer sees them all at 0. | Start with 6 to 8 cards; show new customers "what to do first". | Starts with up to 8 cards; "Show all numbers and panels" brings back the rest. An empty workspace shows what to do first. |
| O7 | Medium | Approvals | One click on Approve approves at once, with no question and no undo, even for AED 43,522. | Ask to confirm, or offer Undo for a few seconds. | Approve asks first and says the price will be locked. |
| O8 | Medium | Team | The employee's name cannot be clicked. The table is squeezed and the Joined column is cut. | Open an employee page from the name; give the table more width. | The name opens the employee page and the table has its full width. The page holds private details, so it asks for two-step sign-in first; without it, it now says so and links to the setup. |
| O9 | Medium | Settings, Company profile | One very long page (about 7 screens) with several separate Save buttons. It is unclear what each one saves. | Split it into tabs with one Save each. | Seven tabs: Company, Legal details, Dates and numbers, Working hours, Tax and quotations, Quotation design, Ownership and history. |
| O10 | Medium | Leads, Deals, Contacts lists | Columns on the right are hidden (Next follow-up, Created, Owner) with no sign that more exist. Billing does show a scroll bar. | Show the same scroll bar on every list. | The same "Scroll columns" bar as in Billing. |
| O11 | Low | Branches | 150 leads show as "without a branch", although their owners are in branches. | Count by the owner's branch, or explain how to set it. | A lead without its own branch counts in its owner's branch. The page explains this. |
| O12 | Low | Dashboard | Leaderboard names are cut ("Anita…") and the Lead source table is cut. | Give both more width. | Both panels are wider and names are not cut. |
| O13 | Low | Setup checklist | Stays at 0 of 8 even when the company details, team and branches are filled in. | Tick finished steps automatically. | Steps already done in the workspace are ticked. The three required reviews still need a person. |
| O14 | Low | Settings | The invitation, tour, security and announcement messages all stack at the top of the first screen. | Show one message at a time. | One message at a time. |

## Employee

| No. | Level | Where | What happens | What to improve | What was done |
| --- | --- | --- | --- | --- | --- |
| E1 | High | New quotation, Products | With the default Standard User role, an employee sees no products: the Products page is empty and "Add from catalogue" is empty. The role allows only products they own, and an admin owns them. Managers and admins see all 12. | Let every employee read the whole catalogue by default. This is a permission change, so it needs your approval. | Approved by the owner. Employees read the whole catalogue; they still cannot change other people's products or see costs. |
| E2 | High | My Day, Activity page | Opening a task shows no Complete, Edit or Reschedule button. It can be completed only from the Activities list. | Add Complete, Reschedule and Edit on the page, and a tick box in My Day. | Mark as done, Reopen, Reschedule and Edit on the page, and a tick circle in My Day. |
| E3 | High | New lead | The CRM warns about a duplicate only after saving, so the second copy already exists. | Check the phone and email while typing. | Matches appear while typing the phone or email, only from records the person may see. |
| E4 | Medium | My Day | The same tasks appear twice ("Assigned to you" and "Recently updated"), and empty boxes take space. | Show one list and hide empty boxes. | One list, each task once. Empty boxes are hidden. |
| E5 | Medium | My Day | Says "No target set for this month" although this employee has a goal of 10 new leads. | Show the employee's goals there. | "My goals" shows the employee's goals and progress. |
| E6 | Medium | Deal | "Mark won" happens at once. It does not ask the final value or date. | Ask for the final value, or offer Undo. | Asks for the final value, saved together with the win. |
| E7 | Medium | Convert lead | A deal can be created with value AED 0 and no close date, so the forecast is wrong. | Ask for a value and an expected date. | Value and expected close date are required when a deal is created. |
| E8 | Medium | Notifications | One notice per item with the same text, "An activity was assigned to you". It does not say which one. | Name the task and group similar notices. | New notices name the record. Similar ones are grouped ("6 more like this"). Notices from before this change keep the old text. |
| E9 | Low | My Day | The falcon offers "Open My Day" while I am already on My Day. | Suggest the next task instead. | On My Day the falcon names the next task and opens it. |
| E10 | Low | New lead | 18 fields on one page, most of them optional. | Show the 5 main fields and a "More details" button. | Main fields first; "More details (13 optional fields)" opens the rest. |
| E11 | Low | New lead | The phone number is copied into WhatsApp without telling me. | Show a tick box, "Same as phone". | A tick box, "WhatsApp is the same as the phone". |

## All logins

| No. | Level | Where | What happens | What to improve | What was done |
| --- | --- | --- | --- | --- | --- |
| A1 | High | Falcon helper | Its message opens over the work. In a new quotation it covered the discount and line total; elsewhere the button covers table cells. | Keep it closed on forms and move it off the content. | The falcon now sits in the top bar. Its message drops below the bar, does not open by itself on forms, and closes when the page changes. |
| A2 | Medium | Arabic | Notification titles stay in English on Arabic pages. | Translate notification titles. | The CRM's own notice texts are translated. Text people wrote stays as written. |
| A3 | Medium | Phone | The dashboard is about 10 screens long and Settings about 9. Quotation and invoice tables must be dragged sideways. | Use shorter pages and cards instead of tables. | Quotation and invoice lines are cards on phones, number cards sit two in a row, and Settings is split into tabs. |
| A4 | Low | Arabic | Some day counts use the wrong word form, such as "3 يوم". | Use the correct plural forms. | Day and item counts use the correct Arabic forms. |
| A5 | Low | Security message | "Your current session is not MFA-verified" is technical, and it returns on every visit. | Say "Turn on two-step sign-in" with one button and a "Later" choice. | "Turn on two-step sign-in" with one button and "Later". |

## Second round

30 December 2026, local test copy, made-up data only.

**Points.** I signed in again as Super Admin, organization admin and employee, and as closed and new customers where needed, and looked at every point in the browser. All 46 are changed.

**Automated checks.**

| Check | Result |
| --- | --- |
| Unit tests | 1,052 passed |
| Database tests | 201 passed, 263 skipped in the main suite; the separate suites also passed |
| Translations, types, code style, format, production build | Passed |
| Older signed-in checks, desktop | 31 groups, 513 steps passed, plus three layout checks |

Several older checks failed at first. Most still expected the old screens or ran out of time when too much ran together; I updated or repeated them. They also showed two faults in my own changes, now fixed: a copied lead hid its copied details, and people saw an edit button on products they may only read.

**What an employee can now see.** Employees may read the whole product list (point E1, approved). They still cannot change shared products, import or export them, or see cost prices.

**Not checked, or still limited.**

- Sending a message from the closed-customer page was tested in the database, not by pressing the button.
- The confirm window for approving a quotation was opened and cancelled as organization admin; an approval was completed in the automated check.
- The older signed-in checks were not repeated at phone size. The points about phone and Arabic were looked at.
- The phone dashboard is shorter but still long: about 5,000 pixels for an employee and 6,400 for an admin.
- Notices created before this change keep their old wording.
- Real email, WhatsApp, Meta, Google, Microsoft and scheduled jobs are still not connected in the test copy.
- The database change `20260101013480` is only in the local test copy. The hosted development database does not have it, so some improvements will not appear there.

## What worked in the first round

| Login | Tasks completed |
| --- | --- |
| Super Admin | Two-step sign-in; new organization in 4 steps; invitation link and the new owner's first sign-in; recording a payment (an amount above the balance is refused); replying to a ticket; reactivating a suspended customer; opening subscriptions, packages, modules, audit, usage, settings and help |
| Organization admin | Approving a quotation; inviting an employee (an existing member is refused); global search; goals; reports; roles; branches; automation; import page; audit log; settings |
| Manager | Sees team records only; approval list; too large a discount is refused; rejecting asks for a comment |
| Employee | New lead (a wrong email is refused); converting to a deal; moving a deal; marking won; completing a task from the list; a colleague's lead is hidden; Team, Settings, Roles, Billing and Automation are closed to them |
| Expired customer | Can read, cannot add; can open a ticket |

## Not covered in the first round

- Real email, WhatsApp, Meta, Google and Microsoft connections: not connected.
- Scheduled jobs (reminders, marking invoices overdue) do not run in the test copy.
- The Assign owner window for several leads was opened but not saved.
- Creating an invoice, inviting a staff member and publishing an announcement: the forms were opened or found, not submitted.
- Employee quotation from start to finish: stopped by E1 in the first round. A manager's quotation was refused for its discount and not submitted again.
- File upload, a full import, and browsers other than Chromium.
- Speed was not measured under load. Most pages opened in under one second, the slowest in about two.

## Test data

`scripts/seed-testing.mjs` fills the local test copy and refuses any other database. It holds one full company (Desert Pearl Trading), eight customers in different states, 30 invoices and 10 support tickets. My testing also added one customer (Amber Bakery LLC), one ticket, two leads, one deal and one open invitation, and turned the suspended customer (Green Oasis) active again. The script was run on this test copy; the final version has not been run from an empty database.
