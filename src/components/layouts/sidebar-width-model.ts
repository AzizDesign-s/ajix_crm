export const minSidebarWidth = 240;
export const maxSidebarWidth = 336;
export function normalizeSidebarWidth(value: unknown): number | null {
  if (typeof value !== "number" || !Number.isFinite(value)) return null;
  return Math.max(minSidebarWidth, Math.min(maxSidebarWidth, Math.round(value / 8) * 8));
}
