import { expect, it, vi } from "vitest";
import { dashboardWidgetHref } from "@/features/dashboard/workspace-dashboard-widget-links";
const access = { leads: true, deals: true, activities: true, reports: true };

it("passes a supported dashboard range to existing report links", () => {
  expect(dashboardWidgetHref("leadSources", access, 30, () => true)).toBe("/app/reports?report=lead_sources&range=30");
  expect(dashboardWidgetHref("wonTrend", access, 365, () => true)).toBe("/app/reports?report=won_lost&range=365");
  expect(dashboardWidgetHref("leaderboard", access, 90, () => true)).toBe(
    "/app/reports?report=team_performance&range=90",
  );
  expect(dashboardWidgetHref("pipeline", access, 17, () => true)).toBeNull();
});

it("requires report, relevant module and budget/field capability before rendering a report destination", () => {
  const fieldCheck = vi.fn(() => true);
  expect(dashboardWidgetHref("leadStatus", { ...access, reports: false }, 90, fieldCheck)).toBeNull();
  expect(dashboardWidgetHref("leaderboard", { ...access, leads: false }, 90, fieldCheck)).toBeNull();
  expect(dashboardWidgetHref("pipeline", { ...access, deals: false }, 90, fieldCheck)).toBeNull();
  expect(fieldCheck).not.toHaveBeenCalled();
  expect(dashboardWidgetHref("pipeline", access, 90, () => false)).toBeNull();
});

it("gates concrete state and self-owned queue URLs separately from reporting", () => {
  const noReports = { ...access, reports: false };
  expect(dashboardWidgetHref("activeDeals", noReports, 90, () => false)).toBe("/app/deals?status=open");
  expect(dashboardWidgetHref("myDay", noReports, 90, () => false)).toBe("/app/my-day");
  expect(dashboardWidgetHref("myOverdue", noReports, 90, () => false)).toBe("/app/activities?who=mine&due=overdue");
  expect(dashboardWidgetHref("myOverdue", { ...noReports, activities: false }, 90, () => false)).toBeNull();
});
