import type { NavGroup } from "@/config/navigation";

export const navigationOrderKey = (favoriteScope: string) =>
  favoriteScope.replace("ajix-workspace-favorites:", "ajix-workspace-navigation-order:");

/** Saved section order. Unknown sections are ignored and new ones keep their usual place at the end. */
export function readNavigationOrder(raw: string, nav: NavGroup[]): string[] {
  const known = nav.map((group) => group.key);
  let saved: unknown = [];
  try {
    saved = raw && raw.length <= 2048 ? JSON.parse(raw) : [];
  } catch {
    // An unreadable value falls back to the usual order.
  }
  const chosen = Array.isArray(saved) ? [...new Set(saved.filter((key): key is string => known.includes(key)))] : [];
  return [...chosen, ...known.filter((key) => !chosen.includes(key))];
}

export function orderNavigation(nav: NavGroup[], raw: string) {
  const byKey = new Map(nav.map((group) => [group.key, group]));
  return readNavigationOrder(raw, nav).map((key) => byKey.get(key)!);
}
