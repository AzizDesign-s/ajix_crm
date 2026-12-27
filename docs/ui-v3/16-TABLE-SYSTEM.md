# 16 Table system

`RecordTable` with `TableToolbar` serves the organization lists.

- **Row 1:** search, three common filters, More filters, saved views, export.
- **Row 2:** view, grouping, focus, visible-column export, columns.
- **Chips:** every applied filter, including those tucked away.
- **Table:** sorting, column order, widths and visibility, frozen first column and actions, sticky headings, selection with bulk actions, preview, keyboard use.
- **Phone:** cards with the same actions.

The state lives in the address, so a view can be shared or reloaded. Lists stay restricted to their allowed filters and sort keys.

`OptimusTable` serves Super Admin with the same look. Joining the two engines is proposed for the rollout.
