# 14 Arabic and right-to-left

- Layout uses logical properties only (`ms-`, `pe-`, `text-start`), so it mirrors without separate rules.
- Arrows that mean direction are flipped. Logos, phone numbers and codes are not.
- Names and other user text use `dir="auto"`; codes sit in `<bdi>`.
- Both message files hold 5,973 keys and are compared by `scripts/check-i18n.mjs`.

**Known:** text typed by people, such as the announcement and role names, stays in the language it was written in. About 450 messages that come from the database are still English; that work is on hold.

## Numbers inside Arabic (28 December)

- Phone numbers in lists are isolated left to right. Before, "+971…" showed its plus sign at the wrong end.
- Example dates in messages are isolated too. Before, "2026-03-31" read as "31-03-2026", the wrong format for an import file.
- Long emails on phone cards now lose their end, not their beginning.

## Activities, calendar and notifications (28 December)

- English titles that are too long now lose their end in Arabic pages, not their beginning.
- Notification text starts on the right in Arabic, whatever language it was written in.

## Charts (28 December)

- Numbers on the vertical axis were drawn over the bars in Arabic. They now sit beside the chart. This is in the shared chart, so the dashboard has it too.
