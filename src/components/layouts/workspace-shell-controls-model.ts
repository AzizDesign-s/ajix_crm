import type { NavGroup, NavItem } from "@/config/navigation";

/** Only a currently authorized workspace navigation item can be a return destination. */
export function workspaceParentRoute(pathname: string, nav: NavGroup[]): NavItem | undefined {
  if (!pathname.startsWith("/app/")) return undefined;
  return nav
    .flatMap((group) => group.items)
    .reduce<NavItem | undefined>((best, item) => {
      if (!item.href.startsWith("/app/") || !pathname.startsWith(item.href + "/")) return best;
      return !best || item.href.length > best.href.length ? item : best;
    }, undefined);
}
