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
