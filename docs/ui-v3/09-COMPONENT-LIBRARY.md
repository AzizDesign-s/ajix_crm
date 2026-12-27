# 09 Component library

The working reference is the gallery at `/design-system`. It returns "not found" unless the app runs in development or `AJIX_DESIGN_GALLERY=1` is set, is not linked from any navigation and uses sample data only.

| Component | Rule |
| --- | --- |
| Button | Primary once per view. Outline for other actions, ghost for tools, danger only for destructive steps. Loading keeps the label. |
| FormField | Every input sits in one. Hint under the field; an error replaces the hint and says how to fix it. |
| Select | From 12 options it becomes searchable. |
| SegmentedGroup | Two to five views of the same data. Use tabs to move between pages. |
| StatCard | One figure with its meaning. For more than four, use the `metric-strip` class around them. |
| PageHeader | Breadcrumb, title, status, description, actions. |
| CardHeader | Actions move under the title when there is no room. |
| Modal / Sheet | Modal for one short decision or form; Sheet for longer detail. Focus starts on the first field with a mouse and keyboard, and returns to the opener. |
| DropdownMenu | `phoneOnly` items appear only where the header has no room for the same control. |
| Avatar | Initials are drawn, not text, so they do not join a link's name. |
| EmptyState | Says what is missing and offers the first step. |
