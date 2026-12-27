import { describe, expect, it } from "vitest";
import { dashboardLeadSourceRows } from "@/features/dashboard/workspace-dashboard-lead-source-model";
describe("lead source cohort performance", () => {
  it("keeps all authorized groups, sorts counts and ties, and uses the created cohort denominator", () => {
    const groups = Array.from({ length: 12 }, (_, i) => ({ name: "Source " + (i + 1), count: 4, converted: i % 2 }));
    const rows = dashboardLeadSourceRows([...groups, { name: "Website", count: 5, converted: 2 }]);
    expect(rows).toHaveLength(13);
    expect(rows?.[0]).toEqual({ name: "Website", count: 5, converted: 2, rate: 40 });
    expect(rows?.find((row) => row.name === "Source 2")?.rate).toBe(25);
  });
  it("shows real zero conversion but never invents a percentage for zero cohort", () => {
    expect(
      dashboardLeadSourceRows([
        { name: "A", count: 3, converted: 0 },
        { name: "B", count: 0, converted: 0 },
      ]),
    ).toEqual([
      { name: "A", count: 3, converted: 0, rate: 0 },
      { name: "B", count: 0, converted: 0, rate: null },
    ]);
  });
  it("distinguishes empty results from malformed totals", () => {
    expect(dashboardLeadSourceRows([])).toEqual([]);
    expect(dashboardLeadSourceRows([{ name: "A", count: 2, converted: 3 }])).toBeNull();
    expect(dashboardLeadSourceRows(null)).toBeNull();
  });
});
