# AJIX CRM: usability, accessibility and scenario test (fourth round)

30 December 2026, version `1c3e7b8`, made-up data on the local test copy. Tested as Super Admin, organization admin, manager and employee, and also as a trial customer, an expired customer and a customer answering a quotation.

**Update, 30 December 2026: all 35 points were worked on** and tried again in the browser on the local test copy. The Result column says what was done. One needs the real server (EM4), and two were only partly checked again (AC4, AC9).

**35 points: 6 high, 18 medium, 11 low.** They are new; points from the earlier rounds are not repeated.

- High: data can be lost, or money, access or a customer can go wrong.
- Medium: slows people down or confuses them.
- Low: polish.

## Super Admin

| No. | Level | Where | What happens | What is needed | Result |
| --- | --- | --- | --- | --- | --- |
| SA1 | High | Dashboard, Overdue | The dashboard shows AED 323.95 overdue. Its link opens Billing with 0 results, because a late invoice that is partly paid is left out. | The link must show the invoices behind the number. | Fixed. The link opens the late invoices, partly paid ones included. |
| SA2 | High | Suspend, Archive, Start offboarding | The question shows only the action, a reason box and Confirm. It does not name the customer or say what will happen. | The customer's name and the effect in one sentence. | Fixed. The question names the customer and says what will happen. |
| SA3 | Medium | Search (Ctrl K) | A caller cannot be found by email. Only the organization's name works. The organization page shows "Active users 1/5" but not who they are. | Search by a person's email or phone, and a list of people on the organization page. | Fixed. Search finds people by email or phone, and the organization page lists its people. |
| SA4 | Medium | Extend a trial | The only button is "Start trial", even when the customer is already on trial. It does not say that days count from today, the new end date or the allowed number of days. | An "Extend trial" button that shows the new end date. | Fixed. "Extend trial" shows the new end date and the allowed days, and warns if the date is earlier than now. |
| SA5 | Medium | Trial and invoices | I extended a trial, credited an invoice and voided it. The customer got no notice of any of them. | A notice in the CRM for each. | Fixed. The customer's administrators get a CRM notice for a changed trial, a credit and a cancelled invoice. |
| SA6 | Low | Organizations, Subscriptions, Billing, Support | These lists cannot be exported. | An Export button. | Fixed. Correction: the export already existed, but was hidden in an icon menu. It is now a visible button. |

## Organization admin

| No. | Level | Where | What happens | What is needed | Result |
| --- | --- | --- | --- | --- | --- |
| OA1 | High | Automation | Without two-step sign-in, a workflow cannot be switched on. The message is technical and does not name the reason. The editor also offers actions that can never be switched on, such as Assign owner and Send email. | Say "Turn on two-step sign-in first" with a link, and offer only actions that work. | Fixed. The page says to turn on two-step sign-in first, with a link, and offers only actions that work. |
| OA2 | Medium | Expired customer | The administrator reads "Contact your administrator to renew". Opening New lead says "Your role does not include this permission". | Say that the subscription ended, and give a button to contact AJIX. | Fixed. The page says the subscription ended and links to contact AJIX. |
| OA3 | Medium | Lead page | Very long. Rarely used boxes sit beside the main ones, some details appear twice, there are several Save buttons, and the Subject box is very narrow. | Main work first, the rest folded away, and a wider Subject box. | Fixed. Main work first, the rest folded, one Save button, wider Subject box. |
| OA4 | Medium | Team | Members, leaving employees, invitations, workload, departments and teams are all on one long page. | Tabs. | Fixed. Four tabs: people, invitations, leaving, structure. |
| OA5 | Medium | Two people editing one record | The second save is refused, which protects the data. The person must reload and type everything again, and cannot see who changed what. | Show who changed it and what, and keep the typed text. | Fixed. It names who saved, lists what changed and keeps the typed text. The second save then works. |
| OA6 | Low | Reports | Days are counted in UTC, not Dubai time. Work done between midnight and 4 am counts for the day before. | Use the company's time zone. | Fixed. Days and months follow the company's time zone. |
| OA7 | Low | Roles | Technical codes such as "leads.read" are shown. | Plain words. | Fixed. Plain words only. |

## Manager

| No. | Level | Where | What happens | What is needed | Result |
| --- | --- | --- | --- | --- | --- |
| MG1 | Medium | Activities | Several activities cannot be selected together, for example to give them to a colleague when someone is ill. Leads can. | Tick boxes with "Assign to" and a new date. | Fixed. Tick boxes with a new owner, a new due date and "Mark as done". |
| MG2 | Medium | Dashboard, My performance | "Overdue tasks" is 3 on the dashboard and 0 on My performance. One counts late calls, the other does not. | One way of counting. | Fixed. Both pages count every overdue activity. |
| MG3 | Medium | Reports, Dashboard | Customer invoices appear in neither. The unpaid and received amounts are only on the Invoices page. | An invoice report and a dashboard card. | Fixed. A "Customer invoices" report (screen, CSV, Excel, PDF) and dashboard cards. |
| MG4 | Low | Dashboard | Side-by-side boxes have different heights and leave large empty gaps. | Boxes that fill the space. | Fixed. Boxes in a row have the same height and fill the width. A short list still leaves some white space inside its box. |

## Employee

| No. | Level | Where | What happens | What is needed | Result |
| --- | --- | --- | --- | --- | --- |
| EM1 | High | Search by phone | A lead saved as +971508825501 is not found in the top search by typing +971508825501 or 0508825501. Only 971508825501 and 508825501 work. The Leads list also misses 0508825501. Numbers typed by hand are saved in any form. An employee may think a caller is new. | Find a number however it is typed, and save all numbers in one form. | Fixed. The top search and Leads find a number however it is typed, and new numbers are saved in one form. |
| EM2 | High | New lead, contact, quotation, invoice | The browser's Back button closes a half-filled form without a question, and the text is lost. Menu links do ask. | Ask on Back too, or keep a draft. | Fixed. Back asks first. Correction: lead, contact, company, deal and product forms already kept a draft; quotation and invoice did not. |
| EM3 | High | Saving after sign-in has ended, or without internet | Both show only "Something went wrong. Please try again", for a few seconds. Trying again cannot help. The typed text stays. | "You are signed out, sign in again" or "No internet", kept on screen. | Fixed. "You are signed out" or "No internet" stays on screen, and the text is kept. |
| EM4 | Medium | Speed | On the test computer, most pages took 1 to 3 seconds to answer. The computer was busy, so this must be measured again on the real server. | Measure on the real server, then make the slowest pages faster: Dashboard, Leads, Deals, Team. | Improved. The dashboard asks for its figures together. On the test computer the nine pages measured answered in 0.4 to 0.7 seconds; the computer was also less busy than in the first test. **Still to do: measure on the real server.** |
| EM5 | Low | Log a call | After "Activity saved", the list said "No activities" until it refreshed, about 3 seconds after the click. | Show the new line at once. | Fixed. The new line shows at once. |
| EM6 | Low | Leads list | The Email column shows a phone number when there is no email. | Call it "Contact", or use two columns. | Fixed. The column is called "Email or phone". |
| EM7 | Low | Greeting | A person named "Dr. …" is greeted "Good to see you, Dr." | Skip titles. | Fixed. Titles are skipped. |
| EM8 | Low | New lead | With a wrong phone or email, the side panel still says "Everything needed is here. You can save." | The panel should mention the mistake. | Fixed. The panel mentions the mistake. |

## Accessibility, phone and Arabic

| No. | Level | Where | What happens | What is needed | Result |
| --- | --- | --- | --- | --- | --- |
| AC1 | Medium | All tables, screen reader | Every column title also contains the long instruction for changing its width. | The instruction only on the width handle. | Fixed. The instruction is only on the width handle. |
| AC2 | Medium | Lists, screen reader | 25 buttons are all called "Record actions" and 17 "Mark complete", without the record's name. | "Actions for Omar", "Mark Site visit complete". | Fixed. The buttons carry the record's name. |
| AC3 | Medium | Lists on phone | On Leads, Contacts, Companies, Deals and Products, the search box is so narrow that only "Searc" fits. | Full-width search. | Fixed. The search box uses the full width. |
| AC4 | Medium | Lists on phone | Tick boxes are 16 pixels and names are 16 pixels high, hard to hit with a finger. | At least 24 pixels, better 44. | Changed: larger tick boxes and names. Checked by eye only, not measured. |
| AC5 | Medium | Phone | Pages are long: Quotations about 10 screens. On a lead, the note box is about two screens down. | Shorter cards, and a fixed bar with Call, Note and Follow-up. | Fixed. A fixed bar on a lead with Call, Note and Follow-up, and shorter cards. |
| AC6 | Medium | Invoices on phone, Arabic | A large amount runs over the edge of its card. | Smaller text, or one card per row. | Fixed. Large amounts stay inside the card. |
| AC7 | Medium | Browser tab | My Day, Approvals, Documents, Billing and the "New…" pages are all called only "AJIX CRM". | The page's name in every tab. | Fixed. The page's name is in the tab. |
| AC8 | Low | Phone forms | Text in some boxes is under 16 pixels. iPhones usually zoom in on such boxes; not tried on an iPhone. | 16 pixels on phones. | Fixed. 16 pixels on phones. Not tried on an iPhone. |
| AC9 | Low | 17 pages, screen reader | Two areas have the same name, and Exports and employee Help skip a heading level. | Different names and correct heading order. | Fixed. The Leads and Activities pages have no such finding now; the other pages use the same parts but were not all checked again. |
| AC10 | Low | Dashboard charts | Very small text, and stage names are cut ("Requirement Gat…"). | Larger text and full names. | Fixed. Larger text and full names. |

## What worked

- A customer declined a quotation on a phone. It asks first, and the staff got a notice.
- A double click created only one lead and one credit. A credit above the balance was refused.
- Keyboard: skip link, visible focus on the pages tried, and the "Mark lost" window keeps the focus and gives it back.
- Zoom at 200% and 400%: no sideways scrolling on seven pages. With "reduce motion" on, no animation was running.
- Automatic contrast check in dark mode: no failures on seven pages; some spots could not be judged automatically.
- An employee cannot open admin pages. An expired customer can read but not add.
- Finding a lead, logging a call, changing a status, rejecting with a required comment, archiving and restoring.

## How it was tested

- 36 organization pages as admin and as employee, and 23 platform pages, were measured on desktop in English and on phone in Arabic. The admin and platform dashboards were checked by eye only.
- The high points were seen in real use and checked again. Some layout points were seen once.
- The accessibility check is not a certificate, and nobody used a real screen reader.

## Not tested in this round

Switching a workflow on with two-step sign-in, a real phone, a real screen reader, many users at once, real email, and the live database. WhatsApp, Meta, Google and Microsoft are not connected yet.

## Checks after the fixes

- Unit tests: 1,076 passed. Database tests: 214 passed; 263 were skipped because they need a separate throw-away setup.
- Translations, types, code rules, formatting and the production build: no errors.
- Two database changes (`20260101013510`, `20260101013520`) exist only on the local test copies. The live and development databases need separate approval.
- Nothing was pushed or deployed.
