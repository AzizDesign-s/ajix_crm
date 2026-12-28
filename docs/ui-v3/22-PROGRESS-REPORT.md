# 22 Progress report

**27 December 2026: first design checkpoint, waiting for the owner's approval.**

| Asked for | State |
| --- | --- |
| Design audit | Done for shared layers and reference screens |
| Shared design system | Done |
| Reusable components | Done; two table engines and two field wrappers remain |
| Gallery | Done, `/design-system` in development |
| Ten reference screens, light and dark | Done |
| Arabic and phone | Done for representative screens |
| Remaining pages | Not started; waits for approval |

## Things that moved

- Dashboard: My Day and Approvals buttons are in the navigation; exports share one menu.
- Leads: Board, Lead age and Duplicate review are section tabs only. Rare filters are under More filters.
- Team: Insights and Hierarchy are section tabs. Other invitation types are in one menu.
- My Day: tomorrow and the next seven days are two tabs of one card.
- Lead: the assignment preview is in the side column.
- Phone: theme and language are in the profile menu.

No pricing, permission, calculation, database or integration rule changed.

## Decisions wanted later

One personalization centre, joining the two table engines, and the sign-in pages.

## 28 December: direction approved, second round done

The owner approved the direction and asked for a floating layout, gradients and animation. These are in the shared parts, so every page has them:

- Floating rail, glass top bar, dialogs, side panels and save bars.
- Gradients on the rail, home greeting, main action, tooltips and figures.
- An animated falcon on the dashboards, My Day, empty lists, errors and a clean import.

The other 123 pages still need their own redesign. The problem map for the CRM is in 25. New images: `screens/floating-*.png`; the before and after images show the first round.

## 28 December: third round, from the owner's feedback

Sidebar foot and collapse control, interactive figures and charts, colour choices, reusable gradient buttons, floating messages, a rebuilt analytics page, one summary on an organization, half-page create screens, the falcon guide on every page and four invoice designs. Images: `screens/round3-*.png`.

The development-database notice is no longer shown to people; it goes to the developer log. The hosted development database still lacks the reviewed migrations. Applying them needs the owner's approval.
