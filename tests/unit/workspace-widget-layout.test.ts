import { expect, test } from "vitest";
import {
  dashboardBrowserKey,
  dashboardWidgetLayout,
  dashboardPreviewCanApply,
  dashboardFocusedWidget,
} from "@/features/dashboard/workspace-widget-layout";

test("defaults to the server-authorized panel order and excludes unavailable or repeated IDs", () => {
  expect(dashboardWidgetLayout("", ["agenda", "recent"])).toEqual({ order: ["agenda", "recent"], hidden: [] });
  expect(
    dashboardWidgetLayout('{"order":["sensitive","recent","recent"],"hidden":["agenda","sensitive"]}', [
      "agenda",
      "recent",
    ]),
  ).toEqual({ order: ["recent", "agenda"], hidden: ["agenda"] });
});

test("ignores invalid/oversized state and scopes preferences per organization and user", () => {
  for (const raw of ["null", "broken", "x".repeat(4097)]) {
    expect(dashboardWidgetLayout(raw, ["agenda"])).toEqual({ order: ["agenda"], hidden: [] });
  }
  expect(
    new Set([dashboardBrowserKey("a", "1"), dashboardBrowserKey("b", "1"), dashboardBrowserKey("a", "2")]).size,
  ).toBe(3);
});

test("temporary expansion cannot reveal a hidden or unauthorized panel or cross the workspace scope", () => {
  const layout = dashboardWidgetLayout('{"order":["agenda","sensitive","recent"],"hidden":["recent"]}', [
    "agenda",
    "recent",
  ]);
  expect(dashboardFocusedWidget({ scope: "one", id: "agenda" }, "one", layout)).toBe("agenda");
  expect(dashboardFocusedWidget({ scope: "one", id: "recent" }, "one", layout)).toBeNull();
  expect(dashboardFocusedWidget({ scope: "one", id: "sensitive" }, "one", layout)).toBeNull();
  expect(dashboardFocusedWidget({ scope: "other", id: "agenda" }, "one", layout)).toBeNull();
  expect(dashboardFocusedWidget(null, "one", layout)).toBeNull();
  expect(layout).toEqual({ order: ["agenda", "recent"], hidden: ["recent"] });
});

test("rejects applying a preview from another workspace or a stale browser layout", () => {
  const draft = { scope: "one", base: "original" };
  expect(dashboardPreviewCanApply(draft, "one", "original")).toBe(true);
  expect(dashboardPreviewCanApply(draft, "two", "original")).toBe(false);
  expect(dashboardPreviewCanApply(draft, "one", "newer")).toBe(false);
});
