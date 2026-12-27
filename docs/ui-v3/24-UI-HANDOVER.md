# 24 UI handover

**Interim.** For anyone continuing this work.

1. Start with 02, 05 and the gallery (`npm run dev`, then `/en/design-system`).
2. Use a semantic token; never a colour value in a component.
3. Use the shared component. If one is missing, add it to `components/ui` and to the gallery.
4. Import `fieldClass` from `components/ui/field-class`. A string exported from a client file loses its value in server pages.
5. Put every visible string in both message files.
6. Take light, dark, Arabic and phone images before calling a page reviewed, then update the tracker (19).
7. Keep these markers, which tests use: `data-optimus-content`, `data-feedback`, `data-shell-search`, `data-nav-badge`.

Work is on the local branch `ui-update`. It has not been pushed or deployed.
