# 01 UI audit

State before the redesign, measured on branch `ui-update` at commit `bc55059` (27 December 2026).

## Scope

Shared layers (styles, shell, components, tables, forms) were read in full. The ten reference screens were reviewed at real size in light, dark, Arabic and phone. The other pages were counted and grouped, not judged one by one: their page-level audit belongs to the rollout (see 19).

## Structure

| Measure | Before | Now |
| --- | --- | --- |
| Styles | 16 style files, about 4,037 lines, with three overlapping themes | One theme; 7 shared files, 814 lines, plus the module files of the shell and platform |
| Page-header implementations | 5 | 1 (`PageHeader`) |
| Metric cards | 3 | 1 (`StatCard`), plus the metric strip layout |
| Primary button styles | 4 | 1 |
| Smallest text | under 12 px in places | 12 px, except initials inside small avatars |

About 480 colours were written directly in CSS. They now sit in the token files, except the sign-in panel (49, waiting for its own redesign), the accent and contrast preferences (64) and a handful of single values.

## Problems found

1. A permanent 87 px welcome banner, an 82 px floating bar and hero cards pushed content to about 470 px. The first lead row started near 800 px on a 900 px screen; it now starts near 500 px.
2. Page titles appeared up to four times on one page, and second-level tabs were repeated as buttons.
3. The sidebar floated, showed about 8 items at 900 px and repeated the profile.
4. The Leads toolbar had about 18 controls in four rows. Team filters took six rows.
5. Large figures broke in the middle of a number. Progress bars always at 100% carried no information.
6. The role page was one long stack with no matrix or search. My Day opened with notifications instead of work. Quotation totals sat below the fold.
7. Two fonts and one serif were mixed across portals.

## Faults found while auditing, now fixed

- The high-contrast preference had no effect inside the portals.
- Selects drawn by server pages (analytics, search, audit) had lost their styling, because a class name was exported from a client file.
- The full-access role was displayed as "No access" in the role editor.
