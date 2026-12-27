# 25 CRM problem map

Which everyday sales problems AJIX solves today, which it does not, and what each gap needs. Counts come from `docs/ORGANIZATION-FEATURE-ACCEPTANCE.csv`: 882 features, 780 implemented, 92 partial, 10 without evidence. No CRM solves every problem; this list says where the next work pays most.

## Solved today

| Problem | Where |
| --- | --- |
| Leads arrive in many places and get lost | Forms, import, landing pages, Leads list |
| Nobody knows who owns a lead | A suggested owner by workload, owner filters |
| The same customer is entered twice | Duplicate review for leads and directory records |
| Old leads are forgotten | Lead age report |
| "What should I do today?" | My Day: overdue, due today, coming days, unread |
| Deals sit in one stage too long | Pipeline stage timing |
| We don't know why we lose | A lost reason is required when a deal is lost |
| Quotations are wrong or unapproved | Line VAT, approvals, locking, revisions |
| Will we reach the target? | Targets, forecast, performance |
| Someone leaves and their customers are stranded | Offboarding with reassignment |
| People see too much | Roles, field access, database policies, audit log |

## Partly solved, and can be finished without an outside provider

These are proposals. The groundwork exists; the part that closes the problem does not.

| Proposal | Exists today | Missing |
| --- | --- | --- |
| **Next step on every deal** | Leads have a next follow-up date | Deals without a planned activity are not listed, and finishing a call or meeting does not ask what comes next |
| **Quiet customers** | Leads record the last contact; an empty search suggests two of your own uncontacted leads | A full list of customers and deals with no contact for a chosen number of days, for staff and managers |
| **Speed to first contact** | Support tickets have a response target | Leads have no target, warning or report |

Each probably needs a small database change, so each needs approval before it reaches the hosted database.

## Waiting for the owner's decision

| Group | What is needed |
| --- | --- |
| Lite and billing-only licences, proration, removal at renewal | Commercial terms |
| Add-ons | A catalogue and prices |
| Payment instructions | Real bank details from the owner |
| Branch and department record access | Who may see whose records |
| Approval delegation | Rules for who may stand in |
| Suspicious sign-in alerts | Which signals to trust |

## Waiting for an outside account

WhatsApp Business, Google Workspace, Microsoft 365, Meta lead capture, real email delivery.

## Built, waiting for a complete check

Most of the 92 partial items: reminders, scheduled reports, automation retries, subscription changes, session expiry, wizards and screen-reader announcements.
