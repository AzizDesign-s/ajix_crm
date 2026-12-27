import { expect, it } from "vitest";
import type { NavGroup } from "@/config/navigation";
import { availableGoShortcuts, shortcutIntent, type ShortcutInput } from "@/components/layouts/command-shortcuts-model";

const nav: NavGroup[] = [
  {
    key: "work",
    labelKey: "work",
    items: [
      { key: "leads", labelKey: "leads", href: "/app/leads", icon: "leads" },
      { key: "calendar", labelKey: "calendar", href: "/app/calendar", icon: "calendar" },
    ],
  },
];
const input = (key: string, extra: Partial<ShortcutInput> = {}): ShortcutInput => ({
  key,
  ctrlKey: false,
  metaKey: false,
  altKey: false,
  shiftKey: false,
  repeat: false,
  isComposing: false,
  defaultPrevented: false,
  ...extra,
});
const context = {
  printableEnabled: true,
  interactionFocused: false,
  paletteOpen: false,
  previousGAt: 100,
  now: 400,
  shortcuts: availableGoShortcuts(nav, false),
};

it("lists only authorized navigation and suppresses customer routes in the platform", () => {
  expect(context.shortcuts).toEqual([{ key: "l", href: "/app/leads", labelKey: "leads" }]);
  expect(availableGoShortcuts(nav, true)).toEqual([]);
  expect(shortcutIntent(input("q"), context)).toEqual({ kind: "clear" });
});
it("supports modifier search even when printable shortcuts are disabled", () => {
  expect(shortcutIntent(input("k", { ctrlKey: true }), { ...context, printableEnabled: false })).toEqual({
    kind: "toggle",
  });
  expect(shortcutIntent(input("K", { metaKey: true }), context)).toEqual({ kind: "toggle" });
});
it("disables printable keys by default and while typing or interacting", () => {
  for (const options of [{ printableEnabled: false }, { interactionFocused: true }, { paletteOpen: true }]) {
    expect(shortcutIntent(input("/"), { ...context, ...options })).toEqual({ kind: "clear" });
    expect(shortcutIntent(input("l"), { ...context, ...options })).toEqual({ kind: "clear" });
  }
});
it("rejects composing, consumed, repeated and modified printable events", () => {
  for (const extra of [{ isComposing: true }, { defaultPrevented: true }, { repeat: true }]) {
    expect(shortcutIntent(input("l", extra), context)).toEqual({ kind: "ignore" });
  }
  for (const extra of [{ ctrlKey: true }, { metaKey: true }, { altKey: true }, { shiftKey: true }]) {
    expect(shortcutIntent(input("l", extra), context)).toEqual({ kind: "clear" });
  }
});
it("handles slash and a timely authorized sequence only", () => {
  expect(shortcutIntent(input("/"), context)).toEqual({ kind: "open" });
  expect(shortcutIntent(input("g"), context)).toEqual({ kind: "prefix" });
  expect(shortcutIntent(input("l"), context)).toEqual({ kind: "go", href: "/app/leads" });
  expect(shortcutIntent(input("l"), { ...context, now: 900 })).toEqual({ kind: "clear" });
  expect(shortcutIntent(input("l"), { ...context, previousGAt: null })).toEqual({ kind: "clear" });
});
