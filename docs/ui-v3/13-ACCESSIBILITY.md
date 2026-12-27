# 13 Accessibility

Target: WCAG 2.2 AA. **This is not a claim of conformance.** Automated rules find only part of the possible problems.

## Checked by machine

axe-core, with the WCAG 2.0, 2.1 and 2.2 A and AA rules, ran on the ten reference screens and the gallery: desktop light and dark in English, desktop light in Arabic, and phone width in both languages.

One finding remains, accepted: the notification bell shows "9+" while its spoken name gives the exact number ("Notifications — 40 unread").

Fixed in this phase: spoken names that did not contain the visible words (workspace switcher, search, profile, navigation counts, product updates, sorting), a scroll area that could not be reached by keyboard, and a loading area without a role.

## Built in

- Visible focus on every control, and focus returned to the opener after a dialog.
- One main heading per page, checked on the reference screens.
- Reduced motion from the system or from the personal preference.
- Status always has a word as well as a colour.

## Not done

- Review with a screen reader by a person.
- Full keyboard walk-through by a person.
- Any page outside the reference set.
