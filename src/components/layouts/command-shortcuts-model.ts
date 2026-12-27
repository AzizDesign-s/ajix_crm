import type { NavGroup } from "@/config/navigation";

const routes = [
  ["d", "/app"],
  ["l", "/app/leads"],
  ["c", "/app/contacts"],
  ["o", "/app/deals"],
  ["q", "/app/quotations"],
  ["a", "/app/activities"],
] as const;

/** The shortcuts and the help are derived from the same authorized navigation. */
export function availableGoShortcuts(nav: NavGroup[], navigationOnly: boolean) {
  if (navigationOnly) return [];
  return routes.flatMap(([key, href]) => {
    const item = nav.flatMap((group) => group.items).find((entry) => entry.href === href);
    return item ? [{ key, href, labelKey: item.labelKey }] : [];
  });
}

export type ShortcutInput = {
  key: string;
  ctrlKey: boolean;
  metaKey: boolean;
  altKey: boolean;
  shiftKey: boolean;
  repeat: boolean;
  isComposing: boolean;
  defaultPrevented: boolean;
};

export function shortcutIntent(
  input: ShortcutInput,
  options: {
    printableEnabled: boolean;
    interactionFocused: boolean;
    paletteOpen: boolean;
    previousGAt: number | null;
    now: number;
    shortcuts: ReturnType<typeof availableGoShortcuts>;
  },
) {
  if (input.defaultPrevented || input.isComposing || input.repeat) return { kind: "ignore" } as const;
  const key = input.key.toLowerCase();
  if ((input.ctrlKey || input.metaKey) && !input.altKey && !input.shiftKey && key === "k")
    return { kind: "toggle" } as const;
  if (
    !options.printableEnabled ||
    options.interactionFocused ||
    options.paletteOpen ||
    input.ctrlKey ||
    input.metaKey ||
    input.altKey ||
    input.shiftKey
  )
    return { kind: "clear" } as const;
  if (key === "/") return { kind: "open" } as const;
  if (key === "g") return { kind: "prefix" } as const;
  const target = options.shortcuts.find((entry) => entry.key === key);
  if (target && options.previousGAt !== null && options.now - options.previousGAt < 800) {
    return { kind: "go", href: target.href } as const;
  }
  return { kind: "clear" } as const;
}
