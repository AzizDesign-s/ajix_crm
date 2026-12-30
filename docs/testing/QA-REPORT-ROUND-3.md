# AJIX CRM: what is still missing (third round)

30 December 2026, version `5d56090`, made-up data on the local test copy. Whole jobs were done as Super Admin, organization admin and employee, and also as a customer and as a new employee. Nothing has been fixed yet.

**27 points: 6 high, 15 medium, 6 low.** No page crashed and no request failed.

- High: money, access or a customer answer can go wrong.
- Medium: slows people down or confuses them.
- Low: polish.

## Super Admin

| No. | Level | Where | What happens | What is missing |
| --- | --- | --- | --- | --- |
| SA1 | High | Billing & Invoices | I issued an invoice to Skyline Auto Rental. The customer got no notice. They see it only if they open Billing. | A notice to the customer's owner when an invoice is issued. |
| SA2 | High | Customer Health | It shows 0 overdue invoices while the dashboard shows AED 323.95 overdue (Oasis Realty Brokers). A late invoice that is partly paid is not counted. | Count every unpaid invoice past its due date. |
| SA3 | Medium | Platform Users | A pending staff invitation cannot be sent again or cancelled. It can only expire. | Resend and Cancel buttons. |
| SA4 | Medium | New invoice | The package name and price must be typed by hand. | Fill them in from the customer's subscription. |
| SA5 | Medium | Platform Users | "Last seen: Not recorded yet" for every person, even while signed in. | Record it, or remove the line. |
| SA6 | Medium | Dashboard | "Organizations 13: Active 11, On trial 3" adds up to 14. | Groups that add up to the total. |
| SA7 | Low | Platform Users | "MFA required" and "MFA not required" are technical. | The words "two-step sign-in", as on other pages. |
| SA8 | Low | Automation | Drafts can be saved but never run. | Make it work, or hide it until it does. |
| SA9 | Low | Release Management, Data Governance | Technical words such as "Legacy flag registry"; backups show "Not verified". | Plain words, and a real backup check before going live. |

## Organization admin

| No. | Level | Where | What happens | What is missing |
| --- | --- | --- | --- | --- |
| OA1 | High | Invite employee | The role is already set to Organization Administrator. If you only type a name and email, the new person gets full control. This happened to me. | No role chosen in advance, or Standard User. |
| OA2 | High | Quotations | A customer accepted a quotation through the link. Nobody got a notice. The status changed silently. | A notice to the quotation's owner and manager. |
| OA3 | High | Customer response link | The customer sees only the quotation number, with Accept and Decline. There are no items, prices, company name or PDF. | Show the quotation on that page before asking for an answer. |
| OA4 | High | After acceptance | An accepted quotation without a deal offers only PDF. There is no next step, and the CRM has no invoices or payments for your own customers. | A "Create deal" or "Mark won" step first. Customer invoices are a new feature to decide on. |
| OA5 | Medium | Goals | Without two-step sign-in, the form to add a goal is hidden and nothing says why. | A line that explains it, with a link to turn it on. |
| OA6 | Medium | Search (Ctrl K) | Forecast, goal, import, duplicate, hierarchy and invoice do not find their pages. | All pages, including those inside tabs, and common words. |
| OA7 | Medium | Company page | There is no button to add a new contact, deal or quotation for that company. | These three buttons, with the company filled in. |
| OA8 | Medium | Import leads | My file had a column "Interest". It was skipped, and the last step did not say so. | "1 column will not be imported" before the import. |
| OA9 | Medium | Documents | Files can only be viewed. To add one, you must first open a lead, deal or other record. | An Upload button that asks for the record. |
| OA10 | Medium | Customer response link | It stops after 48 hours, though the quotation is valid for 30 days. | Let the admin choose, or follow the quotation's date. |
| OA11 | Low | Import leads | A number typed as 050… stays that way, while others start with +971. | Save all numbers in one format. |
| OA12 | Low | Subscription, Settings | "Two-factor" and "two-step sign-in" are both used. | One name everywhere. |

## Employee

| No. | Level | Where | What happens | What is missing |
| --- | --- | --- | --- | --- |
| EM1 | Medium | New quotation | After a company is chosen, the contact list still shows all 78 lines. It is easy to pick a contact from another company. | Show that company's contacts first. |
| EM2 | Medium | New quotation | A new company or contact cannot be added from the form, and the long lists have no search box. | Search, and "Add new" inside the form. |
| EM3 | Medium | Quotation | "Mark as sent" works on one click, with no question and no undo. | A short confirmation. |
| EM4 | Medium | New meeting | No customer can be chosen, and colleagues can be added only after saving. | Customer and participants in the form. |
| EM5 | Medium | Call history | There is no button to record a call. It must be done from Activities. | A "Log a call" button. |
| EM6 | Low | Profile, Company | The profile page is very long and has two theme choices. Empty fields use three different dashes. | Tabs, one theme choice, one dash. |

## Not connected yet (known, not counted above)

Real email, WhatsApp, Meta, Google and Microsoft. Invitations and invoices are not emailed; links must be shared by hand.

## What worked

- Invoice: draft, issue, customer view and part payment.
- Quotation: create, approve, mark as sent, customer accepts on a phone.
- Invite an employee, who set a password and signed in.
- Import with one good and one bad row; assign two leads together.
- Website form, automation rule, support ticket, meeting, file upload.
- Wrong password and forgotten password messages.
- Six employee pages each on phone, in Arabic and in dark mode. One Arabic page logged a text mismatch once; it did not repeat.

## Not tested in this round

Extending a trial, voiding or crediting an invoice, a customer declining, an automation rule really running, real email, and the live database.
