# 05 Design tokens

Order of files: `primitives.css` (raw scales) → `semantic.css` (jobs, light and dark) → `scale.css` (sizes and motion) → `globals.css` (exposes them to Tailwind). Components read semantic tokens only.

| Token | Use |
| --- | --- |
| `background` | Page behind everything |
| `surface` | Cards, tables, fields |
| `surface-muted` | Table heads, hover, disabled fields |
| `surface-elevated` | Menus, popovers, dialogs |
| `surface-sunken` | Track of a segmented control |
| `overlay` | Behind dialogs |
| `foreground`, `muted`, `subtle` | Main, supporting and quiet text |
| `border`, `border-strong` | Dividers, stronger dividers |
| `field-border`, `field-border-hover` | Edge of a field, at least 3:1 |
| `control-border` | Outlined buttons and compact filters |
| `ring` | Keyboard focus |
| `primary`, `primary-hover`, `primary-foreground` | Links and accent text |
| `primary-soft`, `primary-soft-foreground` | Selected chips and gentle emphasis |
| `action-fill`, `action-fill-hover`, `action-fill-foreground` | The one main button |
| `action-gradient`, `action-gradient-hover` | The main action button |
| `rail-gradient`, `hero-gradient`, `tip-gradient`, `canvas-glow` | Navigation, home greeting, tooltips and the light behind a page |
| `float-gap`, `float-radius`, `shadow-float` | Everything that floats: rail, top bar, dialogs, side panels, save bars |
| `falcon-*` | The AJIX falcon |
| `success`, `warning`, `danger`, `info` and `-soft` | Status text and its background |
| `danger-fill` | Destructive button |
| `rail`, `rail-raised`, `rail-border`, `rail-control`, `rail-control-hover`, `rail-badge` | Navigation rail surfaces and lines |
| `rail-text`, `rail-heading`, `rail-foreground`, `rail-active`, `rail-active-surface`, `rail-focus` | Navigation rail text and states |
| `sidebar`, `sidebar-foreground`, `sidebar-active`, `sidebar-active-foreground` | Older names, pointing at the rail tokens |
| `topbar`, `topbar-border` | Top bar |
| `chart-1` to `chart-6`, `chart-neutral`, `chart-grid` | Charts, fixed order |
| `avatar-1` to `avatar-7` | Initials backgrounds |
| `shadow-color` | Tint of every shadow |
| `brand-*`, `accent-*`, `feature-panel*`, `auth-panel-gradient`, `ajix-toggle-*` | Logo mark, sign-in panel and preference toggle |

Size and motion tokens are in 08 and 15. Live samples: `/design-system` in development.

## Third round (28 December)

- `gradient-1` (royal) and `gradient-2` (ember) are button variants for a feature or a celebration, never a second main action.
- `data-ajix-palette` (gold, ocean, emerald) reorders the chart colours. Each order was checked for colour-blind separation in light and dark.
- `data-ajix-cards` (gradient, soft, outline) changes the figure cards. Colour names the kind of figure: money, people, progress, documents, time.
