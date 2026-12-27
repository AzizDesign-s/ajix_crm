import type { NavGroup } from "@/config/navigation";
export const favoriteLimit = 5;
export const favoriteKey = (user: string, org: string) => "ajix-workspace-favorites:v1:" + JSON.stringify([user, org]);

export function readFavorites(raw: string, nav: NavGroup[]): string[] {
  if (!raw || raw.length > 1024) return [];
  const allowed = new Set(nav.flatMap((g) => g.items.map((item) => item.key)));
  try {
    const input: unknown = JSON.parse(raw);
    return Array.isArray(input)
      ? [...new Set(input.filter((key): key is string => typeof key === "string" && allowed.has(key)))].slice(
          0,
          favoriteLimit,
        )
      : [];
  } catch {
    return [];
  }
}

export function updateFavorites(nav: NavGroup[], current: string[], key: string, checked: boolean) {
  const safe = readFavorites(JSON.stringify(current), nav);
  if (!checked) return safe.filter((id) => id !== key);
  return readFavorites(JSON.stringify([...safe, key]), nav);
}

export function groupFavorites(nav: NavGroup[], current: string[]) {
  const ids = readFavorites(JSON.stringify(current), nav);
  const lookup = new Map(nav.flatMap((group) => group.items.map((item) => [item.key, item] as const)));
  const items = ids.flatMap((id) => {
    const item = lookup.get(id);
    return item ? [item] : [];
  });
  if (!items.length) return nav;
  const rest = nav
    .map((group) => ({ ...group, items: group.items.filter((item) => !ids.includes(item.key)) }))
    .filter((group) => group.items.length > 0);
  return [{ key: "__favorites", labelKey: "", items }, ...rest];
}

/** A reorder cannot smuggle hidden/unknown modules or change selected favorites. */
export function reorderWorkspaceFavorites(nav: NavGroup[], current: string[], next: string[]) {
  const safe = readFavorites(JSON.stringify(current), nav);
  const candidate = readFavorites(JSON.stringify(next), nav);
  if (next.length !== safe.length || candidate.length !== next.length || candidate.some((id) => !safe.includes(id)))
    return null;
  return candidate;
}
