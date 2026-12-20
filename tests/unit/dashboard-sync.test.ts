import { describe, expect, it } from "vitest";
import { dashboardSyncInput, preferredDashboardLayout } from "@/features/platform/dashboard-customization-model";

describe("dashboard cross-device preference contract", () => {
  it("keeps existing browser layouts (including explicit defaults) until users choose sync", () => {
    expect(preferredDashboardLayout('["charts"]', ["period"])).toEqual(["charts"]);
    expect(preferredDashboardLayout("[]", ["period"])).toEqual([]);
    expect(preferredDashboardLayout(null, ["period"])).toEqual(["period"]);
    expect(preferredDashboardLayout(null, undefined)).toEqual([]);
  });
  it("accepts only the allowed unique visibility fields and a revision, with no account metadata", () => {
    expect(dashboardSyncInput.safeParse({ revision: 1, hidden: ["charts"] }).success).toBe(true);
    expect(dashboardSyncInput.safeParse({ revision: 1, hidden: ["metrics"] }).success).toBe(false);
    expect(dashboardSyncInput.safeParse({ revision: 1, hidden: ["charts", "charts"] }).success).toBe(false);
    expect(dashboardSyncInput.safeParse({ revision: 1, hidden: [], user_id: "somebody" }).success).toBe(false);
  });
});
