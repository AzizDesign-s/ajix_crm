# 11 Theme architecture

- Light is the `:root` set and dark the `.dark` set in `semantic.css`. Each value is chosen for its theme, not inverted.
- `src/components/theme-runtime` applies light, dark or the system setting.
- Personal preferences (contrast, accent, text size, motion) are attributes on `<html>` and change tokens only (`appearance-preferences.css`).
- Platform branding values set by the Super Admin pass through validated CSS variables (`platform-branding.css`).
- The navigation rail stays midnight in both themes.
