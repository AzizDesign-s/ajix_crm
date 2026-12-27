import { expect, it } from "vitest";
import type { NavGroup } from "@/config/navigation";
import {
  favoriteKey,
  favoriteLimit,
  groupFavorites,
  reorderWorkspaceFavorites,
  readFavorites,
  updateFavorites,
} from "@/components/layouts/workspace-favorites-model";

const item = (key: string) => ({ key, icon: "dashboard" as const, labelKey: key, href: "/app/" + key });
const nav: NavGroup[] = [
  { key: "work", labelKey: "work", items: ["leads", "deals"].map(item) },
  { key: "others", labelKey: "others", items: ["contacts", "companies", "reports", "settings"].map(item) },
];

it("separates user and workspace preference keys, even for delimiter-like inputs", () => {
  expect(new Set([favoriteKey("alice", "one"), favoriteKey("alice", "two"), favoriteKey("bob", "one")]).size).toBe(3);
  expect(favoriteKey("a:b", "c")).not.toBe(favoriteKey("a", "b:c"));
});

it("does not expose revoked views, duplicates, forged paths or remote destinations", () => {
  const raw = JSON.stringify(["leads", "leads", "banned", "/app/secret", "https://example.test", "contacts"]);
  expect(readFavorites(raw, nav)).toEqual(["leads", "contacts"]);
  expect(readFavorites(raw, nav.slice(1))).toEqual(["contacts"]);
  expect(readFavorites("broken", nav)).toEqual([]);
  expect(updateFavorites(nav, [], "banned", true)).toEqual([]);
});

it("moves current authorized links into one group without duplicating active paths", () => {
  expect(groupFavorites(nav, [])).toBe(nav);
  const result = groupFavorites(nav, ["deals", "leads", "invented", "contacts"]);
  expect(result[0]?.items.map(({ key }) => key)).toEqual(["deals", "leads", "contacts"]);
  expect(result[1]?.key).toBe("others");
  const links = result.flatMap(({ items }) => items.map(({ href }) => href));
  expect(new Set(links).size).toBe(links.length);
});

it("caps pins and permits unpinning at the limit", () => {
  const initial = nav
    .flatMap((g) => g.items)
    .slice(0, favoriteLimit)
    .map(({ key }) => key);
  expect(updateFavorites(nav, initial, "settings", true)).toEqual(initial);
  const unpinned = updateFavorites(nav, initial, "leads", false);
  expect(updateFavorites(nav, unpinned, "settings", true)).toEqual([...unpinned, "settings"]);
});

it("keeps favorites membership and authorization while reordering", () => {
  const sample = [
    {
      key: "menu",
      labelKey: "menu",
      items: [
        { key: "a", labelKey: "a", href: "/app/a", icon: "home" },
        { key: "b", labelKey: "b", href: "/app/b", icon: "home" },
      ],
    },
  ] as unknown as Parameters<typeof reorderWorkspaceFavorites>[0];
  expect(reorderWorkspaceFavorites(sample, ["a", "b"], ["b", "a"])).toEqual(["b", "a"]);
  expect(reorderWorkspaceFavorites(sample, ["a", "b"], ["b", "unknown"])).toBeNull();
  expect(reorderWorkspaceFavorites(sample, ["a", "b"], ["a", "a"])).toBeNull();
  expect(reorderWorkspaceFavorites(sample, ["a"], ["b"])).toBeNull();
});
