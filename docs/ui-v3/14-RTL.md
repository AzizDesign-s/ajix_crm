# 14 Arabic and right-to-left

- Layout uses logical properties only (`ms-`, `pe-`, `text-start`), so it mirrors without separate rules.
- Arrows that mean direction are flipped. Logos, phone numbers and codes are not.
- Names and other user text use `dir="auto"`; codes sit in `<bdi>`.
- Both message files hold 5,973 keys and are compared by `scripts/check-i18n.mjs`.

**Known:** text typed by people, such as the announcement and role names, stays in the language it was written in. About 450 messages that come from the database are still English; that work is on hold.
