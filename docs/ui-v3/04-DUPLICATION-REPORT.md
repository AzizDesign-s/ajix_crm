# 04 Duplication report

| Duplicate | Before | Result |
| --- | --- | --- |
| Page headers | 5 implementations | One `PageHeader`; 75 pages call it directly and 16 through a frame component |
| Themes | 3 overlapping sheets | One semantic token file |
| Metric cards | 3 | `StatCard` |
| Button skins | 2 | `buttonClass` |
| Field styling | copied class strings | `fieldClass` |

## Still duplicated, on purpose until the rollout

- Two table engines: `RecordTable` (organization) and `OptimusTable` (Super Admin). They share looks, not code.
- Two field wrappers: `FormField` and `OptimusField`.
- Four local `CommercialLayout` components and two each of `Loading` and `Card`.
- Files outside `components/ui` that still contain a raw element: button 13, input 31, select 12, textarea 1, table 23. Raw selects now share the field border.
- 43 pages have their own heading or none, including sign-in, print and redirect pages.
