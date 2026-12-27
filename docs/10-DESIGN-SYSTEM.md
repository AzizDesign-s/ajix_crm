# 10 — Design System

> Replaced on branch `ui-update` by `docs/ui-v3/` (start with 05-DESIGN-TOKENS.md). The values below describe an earlier version.

All visual values are CSS variables in `src/styles/globals.css`. They are exposed to Tailwind v4 through `@theme inline`. Components use **semantic** utilities (`bg-surface`, `text-muted`, `border-border`, `bg-primary-soft`), never raw palette colours. Dark mode only swaps variable values (`.dark` class set by next-themes).

## Colour tokens

| Token | Light | Dark | Use |
| --- | --- | --- | --- |
| `background` | `#f8fafc` | `#09090f` | page |
| `surface` / `surface-muted` / `surface-elevated` | white / `#f1f5f9` / white | `#12121c` / `#181826` / `#1b1b29` | cards, table headers, popovers |
| `foreground` / `muted` / `subtle` | slate 900 / 500 / 400 | slate 50 / 400 / 500 | text hierarchy |
| `border` / `border-strong` | slate 200 / 300 | `#262637` / `#34344a` | dividers, inputs |
| `primary` (+ `-hover`, `-soft`, `-soft-foreground`) | indigo 600 | indigo 500 | actions, active nav |
| `success`, `warning`, `danger`, `info` (+ `-soft`) | emerald / amber / red / blue | lighter tints | status, alerts |
| `ring` | indigo 500 | indigo 400 | focus outline (always visible on keyboard focus) |
| `chart-1…6`, `chart-grid` | | | recharts series |

The brand gradient (`.brand-gradient`) runs indigo → violet → accent blue. It appears on the auth screen and in highlights, in line with the AJIX gradient identity.

## Typography

- **Inter Variable** for Latin and **IBM Plex Sans Arabic** for Arabic (self-hosted via @fontsource). No external font requests.
- Scale: `text-2xs` (11px), `xs` (12), `sm` (14, default UI), `base`, `lg`, `xl`, `2xl` (page titles).
- Numbers use the `.tabular` class (tabular figures).

## Layout

- App shell: collapsible sidebar (icon-only when collapsed). Below `lg` the sidebar becomes a drawer.
- Content: max width 1600px with 16/24/32px gutters by breakpoint.
- Radius: `rounded-md` for inputs, `rounded-xl` for cards. Spacing follows Tailwind's 4px grid.
- Elevation: three shadow levels derived from `--shadow-color`.

## RTL

- `<html dir="rtl">` for Arabic.
- Components use logical properties (`ms-`, `me-`, `ps-`, `pe-`, `start`, `end`, `text-start`).
- Directional icons flip with `rtl:rotate-180`.
- Toasts move to the bottom-left in RTL.
- PDFs use the same fonts and render Arabic shaping correctly. This was verified by rasterising a generated PDF.

## Motion

Short transitions on hover, focus, and overlays. A global `prefers-reduced-motion` rule disables animation for users who ask for reduced motion.

## Accessibility

- Every input is labelled through `FormField`.
- Icon buttons have `aria-label`.
- Tables use `scope="col"`.
- Dialogs trap focus (Radix).
- `aria-current` marks navigation state.
- Colour is never the only signal: badges carry text.
- Contrast of text tokens meets WCAG AA on both themes for body text. Some chart colours are decorative.
