import { describe, expect, it } from "vitest";
import {
  dashboardComparisonRows,
  previousDashboardPeriod,
} from "@/features/dashboard/workspace-dashboard-comparison-model";
describe("dashboard equal-period comparison", () => {
  it("returns an immediately preceding, nonoverlapping interval of equal duration", () => {
    const from = new Date("2026-12-22T00:00:00Z"),
      to = new Date("2026-12-23T00:00:00Z");
    const previous = previousDashboardPeriod(from, to)!;
    expect(previous.to.getTime()).toBe(from.getTime() - 1);
    expect(previous.to.getTime() - previous.from.getTime()).toBe(to.getTime() - from.getTime());
    expect(previousDashboardPeriod(to, from)).toBeNull();
  });
  it("preserves real zero counts and signed changes, and omits unavailable metrics", () => {
    const current = { leads: { new: 4, converted_in_period: null }, deals: { won: 0, lost: 5 } };
    const previous = { leads: { new: 1, converted_in_period: 2 }, deals: { won: 2, lost: 5 } };
    expect(dashboardComparisonRows(current, previous, ["newLeads", "convertedLeads", "wonDeals"])).toEqual([
      { key: "newLeads", current: 4, previous: 1, delta: 3, relativeChange: 3 },
      { key: "wonDeals", current: 0, previous: 2, delta: -2, relativeChange: -1 },
    ]);
  });
  it("does not invent a relative percentage from a zero previous count", () => {
    expect(dashboardComparisonRows({ leads: { new: 3 } }, { leads: { new: 0 } }, ["newLeads"])).toEqual([
      { key: "newLeads", current: 3, previous: 0, delta: 3, relativeChange: null },
    ]);
    expect(
      dashboardComparisonRows({ leads: { new: 0 } }, { leads: { new: 0 } }, ["newLeads"])[0]?.relativeChange,
    ).toBeNull();
  });
});
