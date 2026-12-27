import { expect, test } from "vitest";
import { dashboardDealAverages } from "@/features/dashboard/workspace-dashboard-deal-averages-model";
test("distinguishes zero monetary/duration averages from empty or forbidden cohorts", () => {
  expect(
    dashboardDealAverages({ average_size: { count: 2, value: "0.000" }, average_cycle: { count: 1, days: "0.0" } }),
  ).toEqual({ size: { count: 2, value: "0.000" }, cycle: { count: 1, days: "0.0" } });
  expect(dashboardDealAverages({ average_size: { count: 0, value: null }, average_cycle: null })).toEqual({
    size: { count: 0, value: null },
    cycle: null,
  });
});
test("rejects malformed and inconsistent metric data", () => {
  expect(dashboardDealAverages(null)).toEqual({ size: null, cycle: null });
  expect(
    dashboardDealAverages({ average_size: { count: 0, value: "1" }, average_cycle: { count: 1, days: null } }),
  ).toEqual({ size: null, cycle: null });
});
