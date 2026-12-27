import { expect, it } from "vitest";
import {
  addDashboardPreset,
  changeDashboardPreset,
  dashboardPresetKey,
  readDashboardPresets,
} from "@/features/dashboard/workspace-dashboard-presets-model";
import { dashboardBrowserKey, dashboardWidgetLayout } from "@/features/dashboard/workspace-widget-layout";

const allowed = ["pipeline", "calendar"];
const layout = { order: ["calendar", "pipeline"], hidden: ["calendar"] };

it("keeps named layouts separate from active browser/widget state and other workspaces", () => {
  const scope = dashboardBrowserKey("workspace-1", "user-1");
  expect(dashboardPresetKey(scope)).not.toBe(scope);
  expect(dashboardPresetKey(scope)).not.toBe(dashboardPresetKey(dashboardBrowserKey("workspace-2", "user-1")));
  expect(dashboardPresetKey(scope)).not.toBe(dashboardPresetKey(dashboardBrowserKey("workspace-1", "user-2")));
  expect(dashboardWidgetLayout("", allowed)).toEqual({ order: allowed, hidden: [] });
});

it("restores only currently available widgets, with new widgets in default order", () => {
  const raw = JSON.stringify([
    {
      name: "Calendar",
      layout: {
        order: ["calendar", "revoked", "calendar"],
        hidden: ["revoked", "calendar"],
        extraData: "never restored",
      },
    },
  ]);
  expect(readDashboardPresets(raw, allowed)).toEqual([{ name: "Calendar", layout }]);
  expect(readDashboardPresets(raw, ["pipeline"])).toEqual([
    { name: "Calendar", layout: { order: ["pipeline"], hidden: [] } },
  ]);
});

it("caps names and count without replacing any preset or accepting unreadable storage", () => {
  const first = addDashboardPreset([], "  نظرة عامة  ", layout, allowed);
  expect(first.presets?.[0]?.name).toBe("نظرة عامة");
  const presets = Array.from({ length: 5 }, (_, index) => ({ name: "View " + index, layout }));
  expect(addDashboardPreset(presets, "view 0", layout, allowed).error).toBe("duplicate");
  expect(addDashboardPreset(presets, "A sixth view", layout, allowed).error).toBe("limit");
  expect(addDashboardPreset([], "pii@example.test", layout, allowed).error).toBe("name");
  expect(readDashboardPresets("broken", allowed)).toBeNull();
});

it("preserves only permitted wide widgets across browser and named layouts", () => {
  const input = { ...layout, wide: ["calendar", "revoked", "calendar"] };
  expect(dashboardWidgetLayout(JSON.stringify(input), allowed)).toEqual({ ...layout, wide: ["calendar"] });
  const preset = addDashboardPreset([], "Wide", input, allowed);
  expect(preset.presets?.[0]?.layout.wide).toEqual(["calendar"]);
  expect(readDashboardPresets(JSON.stringify(preset.presets), ["pipeline"])).toEqual([
    { name: "Wide", layout: { order: ["pipeline"], hidden: [] } },
  ]);
  expect(dashboardWidgetLayout(JSON.stringify({ ...layout, wide: { calendar: true } }), allowed)).toEqual(layout);
});

it("renames and duplicates only the exact selected layout and rejects stale edits", () => {
  const existing = [
    { name: "Calendar", layout },
    { name: "Other", layout: { order: allowed, hidden: [] } },
  ];
  expect(changeDashboardPreset(existing, existing[0]!, "rename", "New name", allowed)).toEqual({
    presets: [{ name: "New name", layout }, existing[1]],
    selected: "New name",
  });
  expect(changeDashboardPreset(existing, existing[0]!, "duplicate", "Copy", allowed)).toEqual({
    presets: [...existing, { name: "Copy", layout }],
    selected: "Copy",
  });
  expect(changeDashboardPreset(existing, existing[0]!, "rename", "other", allowed)).toEqual({ error: "duplicate" });
  expect(
    changeDashboardPreset(existing, { ...existing[0]!, layout: { order: allowed, hidden: [] } }, "delete", "", allowed),
  ).toEqual({ error: "conflict" });
  expect(changeDashboardPreset(existing, existing[0]!, "delete", "", allowed)).toEqual({
    presets: [existing[1]],
    selected: "",
  });
});
