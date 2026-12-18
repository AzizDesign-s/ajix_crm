# 11 — Component Library

Reusable components live in `src/components`. Feature-specific components live in `src/features/<module>/components.tsx`.

## `components/ui`

| File | Components |
| --- | --- |
| `button.tsx` | `Button` (variants: primary, secondary, outline, ghost, danger, danger-outline, link; sizes xs–lg, icon, icon-sm; `loading`), `buttonClass()` for links |
| `spinner.tsx` | `Spinner` |
| `input.tsx` | `Input`, `Textarea`, `PasswordInput` (show/hide), `SearchInput`, `CurrencyInput`, `PhoneInput`, `DateInput`, `DateTimeInput`, `DateRangePicker` |
| `select.tsx` | `Select` (native, accessible, `options` + `placeholder`) |
| `controls.tsx` | `Checkbox`, `Switch`, `RadioGroup`, `MultiSelect` |
| `form-field.tsx` | `FormField` (label, required marker, hint, error, `aria-describedby`) |
| `card.tsx` | `Card`, `CardHeader`, `CardBody`, `StatCard`, `ChartCard` (with screen-reader summary) |
| `badge.tsx` | `Badge` (tones), `StatusBadge` (maps statuses to tones), `toneOf()` |
| `avatar.tsx` | `Avatar` (image or initials) |
| `feedback.tsx` | `Skeleton`, `PageSkeleton`, `EmptyState`, `ErrorState`, `Alert` |
| `page-header.tsx` | `PageHeader` (title, description, breadcrumbs, actions), `Breadcrumb`, `SectionHeader`, `LinkTabs` (URL tabs), `DescriptionList` |
| `overlay.tsx` | `Modal`, `Sheet`/`Drawer`, `ConfirmDialog`, `DropdownMenu`, `ContextMenu`, `Tooltip`, `Popover`, `Tabs`, `Accordion` (Radix based) |

## Data

- `data-table/record-table.tsx` — generic TanStack table:
  - sortable headers bound to URL parameters
  - column visibility
  - row selection with bulk actions
  - mobile card layout
- `data-table/entity-table.tsx` — wires the record table to contacts, companies, deals, and products bulk handlers.
- `data-table/table-toolbar.tsx` — debounced search, filter selects, date range. Everything is written to the URL.
- `data-table/pagination.tsx` — page and page-size control.

## Forms

`forms/record-form.tsx` is a generic react-hook-form + Zod form driven by field specs:
- Field types: `text`, `email`, `tel`, `url`, `number`, `currency`, `date`, `datetime`, `textarea`, `select`, `multiselect`, `checkbox`.
- Field options: `span`, `showWhen`, `dependsOn`, `hint`, `readOnly`.
- Uses a schema registry keyed by name, so server components can pass the schema by key.
- Warns about unsaved changes and maps server field errors onto inputs.
- `redirectTo` supports `:id`.

## Layout and navigation

- `layouts/app-shell.tsx`:
  - sidebar and mobile drawer
  - top bar with organization switcher, quick create, notification centre, theme and language switchers, user menu
  - offline banner and subscription banner
- `layouts/command-palette.tsx` — ⌘K / Ctrl+K global search (`global_search` RPC) and `g d`, `g l`, `g c`, … shortcuts.

## Other shared components

- `charts/` — `AreaChartView`, `BarChartView`, `DonutChartView`. Lazy loaded with `ssr:false`, theme-aware colours.
- `kanban/kanban-board.tsx` — @dnd-kit board with keyboard sensors, optimistic moves, rollback on error, and a `beforeMove` hook (for example the lost-reason prompt).
- `shared/record-panels.tsx` — notes, activities, attachments, tags, and timeline panels for any record.
- `shared/record-header-actions.tsx` — call, email, and WhatsApp (link) actions.
- `shared/date-range-filter.tsx` — preset and custom date range in the URL.

## Hooks and stores

- `hooks/use-action.ts` — runs a server action, shows a toast, refreshes the router.
- `hooks/use-locale-path.ts` — builds locale-prefixed paths.
- `stores/ui.ts` — zustand store for sidebar state (persisted) and command palette state.
