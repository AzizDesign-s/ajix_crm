import { describe, expect, it } from "vitest";
import { dashboardPeriodCounts } from "@/features/dashboard/workspace-dashboard-period-counts";
import type { WorkspaceContext } from "@/lib/permissions";

const ctx = (fieldPermissions: WorkspaceContext["fieldPermissions"] = [], modules = ["leads", "deals"]) =>
  ({
    permissions: { "leads.read": "own", "deals.read": "own" },
    role: { is_superuser: false },
    modules,
    fieldPermissions,
    accessLevel: "write",
  }) as unknown as WorkspaceContext;

describe("dashboard period event counts", () => {
  it("renders real zero and nonzero counts independently", () => {
    expect(dashboardPeriodCounts(ctx(), { leads: { converted_in_period: 0 }, deals: { won: 3, lost: 2 } })).toEqual({
      converted: 0,
      won: 3,
      lost: 2,
    });
  });
  it("does not invent unavailable counts", () => {
    expect(
      dashboardPeriodCounts(ctx(), { leads: { converted_in_period: null }, deals: { won: -1, lost: "2" } }),
    ).toEqual({ converted: null, won: null, lost: null });
  });
  it("omits counts when the corresponding module or field is unavailable", () => {
    const data = { leads: { converted_in_period: 7 }, deals: { won: 3, lost: 2 } };
    expect(
      dashboardPeriodCounts(
        ctx([
          { entity: "lead", field: "converted_at", access: "hidden" },
          { entity: "deal", field: "won_at", access: "hidden" },
        ]),
        data,
      ),
    ).toEqual({ converted: null, won: null, lost: 2 });
    expect(dashboardPeriodCounts(ctx([], []), data)).toEqual({ converted: null, won: null, lost: null });
  });
});
