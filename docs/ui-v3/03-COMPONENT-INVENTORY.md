# 03 Component inventory

| Layer | Folder | Holds |
| --- | --- | --- |
| Primitives | `src/components/ui` | Button, inputs, selects, checkbox, switch, radio, badge, avatar, card, StatCard, ChartCard, PageHeader, LinkTabs, Breadcrumb, SegmentedGroup, Modal, Sheet, ConfirmDialog, DropdownMenu, Popover, Tooltip, Accordion, Alert, EmptyState, ErrorState, skeletons, FormField |
| Tables | `src/components/data-table` | RecordTable, EntityTable, TableToolbar, Pagination, columns, saved views, rules, active filters |
| Shell | `src/components/layouts`, `src/features/shell` | Rail, top bar, command palette, section tabs, announcement bar, favourites, recents |
| Forms | `src/components/forms` | RecordForm, drafts, unsaved-change guard |
| Platform | `src/components/platform` | List controls, OptimusTable, create-form sections, wizard panel |
| Record parts | `src/components/shared` | Header actions, pager, quick edit, panels, date range |
| Charts | `src/components/charts` | Area, bar, donut and funnel wrappers over Recharts |

New in this phase: `SegmentedGroup` and `Segment`, `FilterSelect`, `field-class.ts`, `announcement-bar.tsx`, the metric strip and the gallery.

Removed: `crm-theme.css`, `optimus-platform.css`, `workspace-admin-header.tsx`.
