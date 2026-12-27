# 20 Visual regression

## What exists

A local Playwright script takes each reference screen signed in with synthetic people, in seven variants: English light and dark, Arabic light and dark (1440 × 900), English light and dark, and Arabic light (390 × 844). It also reports sideways overflow, page height and the number of main headings.

Last run: 27 December 2026, 88 images. No overflow, one main heading on each.

The images were compared by eye. There is no automatic pixel comparison yet; baselines should be set only after the direction is approved.

Two small changes were made after that run: the phone profile menu, and the lines of the Organizations figures.

## Images

| File | Shows |
| --- | --- |
| [before-after-admin.png](screens/before-after-admin.png) | Before (left) and now (right) |
| [before-after-orgs.png](screens/before-after-orgs.png) | Before (left) and now (right) |
| [before-after-dashboard.png](screens/before-after-dashboard.png) | Before (left) and now (right) |
| [before-after-leads.png](screens/before-after-leads.png) | Before (left) and now (right) |
| [before-after-lead.png](screens/before-after-lead.png) | Before (left) and now (right) |
| [before-after-myday.png](screens/before-after-myday.png) | Before (left) and now (right) |
| [before-after-team.png](screens/before-after-team.png) | Before (left) and now (right) |
| [before-after-role.png](screens/before-after-role.png) | Before (left) and now (right) |
| [before-after-quote.png](screens/before-after-quote.png) | Before (left) and now (right) |
| [before-after-settings.png](screens/before-after-settings.png) | Before (left) and now (right) |
| [after-dark.png](screens/after-dark.png) | Ten screens in dark |
| [after-arabic.png](screens/after-arabic.png) | Six screens in Arabic |
| [after-phone.png](screens/after-phone.png) | Ten screens on a phone |
| [after-phone-arabic.png](screens/after-phone-arabic.png) | Five screens on a phone in Arabic |

All people and organizations in the images are synthetic.

## Page height on desktop (px)

| Screen | Before | Now |
| --- | --- | --- |
| Dashboard | 5,274 | 4,248 |
| My Day | 2,678 | 1,326 |
| Leads | 2,385 | 2,113 |
| Lead | 2,211 | 2,091 |
| Super Admin | 2,159 | 1,885 |
| Quotation | 1,363 | 1,126 |
| Settings | 5,752 | 5,664 |
| Role | 6,322 | 6,806 |

The role page is taller because every permission is now a visible row, with search and a module list to reach it.
