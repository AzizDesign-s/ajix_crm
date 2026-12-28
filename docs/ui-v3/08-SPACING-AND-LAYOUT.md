# 08 Spacing and layout

Spacing steps by 4 px.

| Part | Size |
| --- | --- |
| Sidebar | 256 px, collapsed 68 px, adjustable by the user |
| Top bar | 60 px |
| Page padding | 16 px phone, 20 px from 640, 28 px from 1024, 40 px from 1920 |
| Controls | 36 compact, 40 standard, 44 large |
| Table row | 46 px minimum |
| Form width | 960 px |
| Content width | up to 1600 px; tables may use the full width |
| Corners | 6, 8, 10 and 12 px |

Cards use a border. Shadows are for things that float: menus, dialogs, popovers.

## Floating layout (owner's request, 27 December)

- The rail, top bar, dialogs, side panels and save bars float with a 0.75rem gap, a rounded edge and a soft shadow.
- `--topbar-height` is the space the bar takes including its gaps. Sticky parts below it must use that token.
- The save bar of a long form uses the `action-dock` class.
- Side panels use `deck-start` or `deck-end`, so they slide from the correct edge in Arabic.

## Third round (28 December)

- The collapse control sits at the middle of the rail edge. The rail shows no scrollbar; its content fades where there is more. Its foot is "Powered by", then the profile.
- Sidebar width moved to My profile, Dashboard and sidebar.
- A page for adding a record gives one half to the form and one to the AJIX panel (`buddy` on the create frame). Pages that already have a side column get a compact panel. The quotation page keeps its full width for line items.
- `data-save-bar` or `action-dock` lifts the falcon above a save bar.
