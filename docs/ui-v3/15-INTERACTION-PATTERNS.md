# 15 Interaction patterns

| Motion token | Time | Use |
| --- | --- | --- |
| `motion-press` | 100 ms | Press |
| `motion-hover` | 150 ms | Hover, colour |
| `motion-menu` | 180 ms | Menus, popovers |
| `motion-panel` | 220 ms | Dialogs |
| `motion-drawer` | 260 ms | Drawer, sheet |

- A filter panel stays open while filters are being chosen.
- A destructive step names what it affects and asks first.
- Unsaved work is guarded when leaving.
- Buttons and results should use the same word. Results still need this check page by page.
- Ctrl K opens search from every page.

## Motion (owner's request, 27 December)

| What moves | How | Made with |
| --- | --- | --- |
| Marker of the current page | Slides between menu items | Motion (the current name of Framer Motion) |
| Falcon | Waves, searches, looks alarmed or celebrates for under 3 seconds, then rests | Motion |
| Dialogs, menus, popovers, tooltips | Grow out of their control and shrink back | CSS |
| Side panels | Slide from their own edge | CSS |
| Page content | Settles in 320 ms | CSS |
| Banner light | Drifts once, 4.6 seconds, then rests | CSS |

- Nothing loops. Moving content beside work distracts, and movement over five seconds would need a pause button.
- Device and personal "reduce motion" settings stop all of it.
- The engine loads after the page is usable.
- Lottie is not installed. The falcon is drawn in code, follows the theme, needs no player and carries no third-party licence. A Lottie file can be added later if the owner supplies one with its licence.

## Third round (28 December)

- **Figure cards** with data behind them open a chart, the highest, average and latest values, and a link to the records.
- **Charts**: press a name in the legend to hide that series; the tooltip shows every value.
- **Analytics**: four figures drive one chart, with the answer written as a sentence. Month comparison and payments are under tabs.
- **Falcon guide** (`features/guide`, `/api/guide`): tells each person about unread notices, due activities, approvals waiting and new leads today, or for platform staff open tickets, overdue invoices and new organizations. Counts are read with the person's own session, so nobody hears about records they cannot see. It asks on arrival, when the unread count changes, and once a minute while the page is visible; it dances when something new arrives. It is not a chat.
- **Invoices**: four designs with the same figures. The choice is remembered per browser; one design for a whole organization would need a database change.

## Page rollout, group 1: sales records (28 December)

- **Disclosure** (`components/ui/disclosure.tsx`): occasional controls stay one press away. Used for timeline filters, competitor names, record images, categories and commercial history. A control used on most visits never goes in one.
- `PageHeader` takes `stack` for records with long names and many actions: the title has the full width and actions sit below, main action first.
- A work list row is one link with an icon, title, date and status. Lead age adds a bar compared with the oldest lead on the page: blue under 30 days, amber from 30, red from 90. The words always carry the number.

## Page rollout, group 2: sales lists, boards, price lists, duplicates and import (28 December)

- **One list toolbar.** Contacts, companies and products now use the same toolbar as leads and deals. First row: search, three filters, more filters, saved view, export. Quick filters and conditions are under "More filters".
- **Phones**: three rows of controls instead of up to six. View, grouping and column controls show icons there; their names stay for screen readers. Quotations open as cards on a phone until the reader picks the list.
- **Header actions**: the main action is gold, import is outlined, archived and deleted records are plain text and come last on phones. Buttons that only repeated a tab directly above were removed; the tab goes to the same page.
- **Duplicate review**: both records side by side, with confidence, matched fields and age above them.
- **Price lists**: lists first, the create form beside them, rename and archive under one disclosure.
- **Pipeline**: open and weighted value are figure cards, and stages have bars.

## Page rollout, group 3: activities, calendar, communication, notifications, documents and exports (28 December)

- **One icon and colour per activity type**, shared by the list, the calendar and the detail page. The type is also written, so colour is never the only sign.
- **Activities**: overdue and priority badges, the related record on its own line, cards on phones, task figures as gradient cards.
- **Activity detail**: work on the left, related records, schedule and reminder beside it. Empty details are left out.
- **Checklist**: progress bar and a check icon for each item.
- **Calendar**: on phones the month shows dots, with the days listed below. Availability opens from a button in the header.
- **Communication**: submission status beside the message. Pressing a variable puts it at the cursor.
- **Notifications**: grouped by day, with a category icon and an unread dot.
- **Timeline filter**: the panel stays open after Reset. Before, it closed while in use.

## Page rollout, group 4: reports, performance and team (28 December)

- **Reports**: the report comes first. A grouped list of reports on the left (folded below desktop width), then dates and filters, totals, chart and table. Saving, sharing and reminders open in a side panel; the three download formats share one Export menu.
- **Totals** (`report-figures-model.ts`): only amounts that can honestly be added are added. Rates, averages and counts that overlap are left in the table.
- **Small figures and progress** (`components/ui/figures.tsx`): `Figures` for labelled numbers inside a card, `Meter` for progress. The amount is always written too. The headline numbers of a page stay `StatCard`.
- **Performance**: four gradient cards, comparison bars, a six-month chart with its table one press away. With no records it shows the table, not an empty chart.
- **Team insights** compares teams and departments and never adds them together, because the same person can be in both.
- **Employee page**: work on the left, contact details, manager and account help on the right.
- **Crowded charts**: names under the bars are set at an angle when they would run into each other.
- Explanations of how a number is calculated are under "How this is calculated".

## Page rollout, group 5: automation, marketing and billing (29 December)

- **Automation builder**: three numbered steps (When, If, Then) with the rule written in plain words beside them. Lead source, status, priority, owner, pipeline and stage are chosen by name instead of typed as a code. Only fields that suit the trigger are offered; a value saved earlier is always kept.
- **Automation list**: figure cards for the last 30 days, then the list, then three ready-made templates.
- **Adding a campaign or website form** opens the half-page form with the falcon panel (`?new=`), not a narrow form beside the list.
- **Row menu and side panel** (`campaign-row-menu.tsx`, `components/ui/route-sheet.tsx`): the five campaign edits sit in one menu, each opening a side panel that has its own address.
- **`menu` on a table column**: the cell is already one menu button, so phones show it directly instead of inside a second menu.
- **Totals** on campaigns and the marketing report appear only when every row is loaded.
- **Billing**: invoices first, reminders and billing contact beside them. One invoice opens as its own view with figures, a paid bar, items and payments.
- Long notes sit under a fold ("What automations can and cannot do", "How these numbers are counted").

## Page rollout, group 6: branches, roles, security, profile, help and record forms (29 December)

- **Branches**: one card per branch with its figures, manager, address and hours. Adding opens the half-page form (`?new=branch`); editing and placing an employee open a side panel.
- **Roles**: cards instead of a table. Comparing two roles starts with one sentence that says how much differs, then each module on its own fold.
- **Security**: "Your account" and "This workspace" are separate sections.
- **Profile** (`profile-sections.tsx`): a menu beside the page shows which section you are in. It also brings a linked section into view when the page loads after the link was followed.
- **Help**: guides grouped by the work they are for; common questions below. **Support**: a new ticket opens the half-page form (`?new=`).
- **Edit lead, deal, contact and company** use the same half page with the falcon as the add pages.
- **Falcon and save bars**: on phones the falcon sits above a two-row save bar, so it never covers a button.
- **Hidden text in a table heading** needs `relative` on the cell. Without it the text escapes the scrolling table and widens the page.

## Page rollout, group 7: platform administration (29 December)

- **List figures** are separate gradient cards. Where a figure matches a filter, pressing it narrows the list. Phones show two per row.
- **Subscription** has four sections: overview, licences, requests and history. The Requests tab shows how many requests wait for an answer.
- **Packages**: one "…" menu per row. Archive, make available and delete ask first and name the package.
- **Audit log**: the action in words with its code beneath. In Arabic a code without known words is shown as the code only.
- **Roles**: one row per area with View and Manage labels.
- **Analytics**: the reporting period is one press. Module names follow the language.
- **Payment comparison, refresh schedule, automation, releases**: form on one side, explanation or status on the other.
- **New package and new announcement** use the half page with the falcon.
- **Figures such as "1 / 5" and "2.0 GB"** sit in `<bdi dir="ltr">` so they do not turn around in Arabic.

## Page rollout, group 8: public and sign-in pages (29 December)

- **One sign-in family**: sign-in, password reset, two-factor, invitation and the status pages share a floating gradient panel beside the form. The separate older style is gone.
- **The falcon reacts** to the email, password and code fields and to a problem on the page. It never reads what is typed and is hidden from screen readers; the form carries every message. Phones show the falcon above the form, without the speech bubble.
- **Customer and guest pages** have a floating AJIX bar with language and theme.
- **Quotation response** is half and half: three numbered steps beside the task. It still shows no prices.
- **Page not found and unexpected error** say what happened and offer the next step.
- **Choose your workspace** outlines the current one and has a sign-out button. The restricted workspace page also has one.
