# 15 Interaction patterns

| Motion token | Time | Use |
| --- | --- | --- |
| `motion-press` | 100 ms | Press |
| `motion-hover` | 150 ms | Hover, colour |
| `motion-menu` | 180 ms | Menus, popovers |
| `motion-panel` | 220 ms | Dialogs |
| `motion-drawer` | 260 ms | Drawer, sheet |

- A filter panel stays open while filters are being chosen.
- A destructive step names what it affects and asks first.
- Unsaved work is guarded when leaving.
- Buttons and results should use the same word. Results still need this check page by page.
- Ctrl K opens search from every page.

## Motion (owner's request, 27 December)

| What moves | How | Made with |
| --- | --- | --- |
| Marker of the current page | Slides between menu items | Motion (the current name of Framer Motion) |
| Falcon | Waves, searches, looks alarmed or celebrates for under 3 seconds, then rests | Motion |
| Dialogs, menus, popovers, tooltips | Grow out of their control and shrink back | CSS |
| Side panels | Slide from their own edge | CSS |
| Page content | Settles in 320 ms | CSS |
| Banner light | Drifts once, 4.6 seconds, then rests | CSS |

- Nothing loops. Moving content beside work distracts, and movement over five seconds would need a pause button.
- Device and personal "reduce motion" settings stop all of it.
- The engine loads after the page is usable.
- Lottie is not installed. The falcon is drawn in code, follows the theme, needs no player and carries no third-party licence. A Lottie file can be added later if the owner supplies one with its licence.
