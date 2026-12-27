import type { NavGroup } from "@/config/navigation";

type NavItem = NavGroup["items"][number];

/** Pages whose visible name contains the text. Only already authorized navigation is searched. */
export function filterNavigation(nav: NavGroup[], text: string, label: (item: NavItem) => string): NavGroup[] {
  const wanted = text.trim().toLocaleLowerCase();
  return nav.flatMap((group) => {
    const items = group.items.filter((item) => label(item).toLocaleLowerCase().includes(wanted));
    return items.length ? [{ ...group, items }] : [];
  });
}
