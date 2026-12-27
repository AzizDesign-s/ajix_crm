import { describe, expect, it } from "vitest";
import {
  dashboardRecentVisible,
  dashboardView,
  permittedDashboardWidgetIds,
} from "@/features/crm/workspace-dashboard-view";
import type { WorkspaceContext } from "@/lib/permissions";
const ctx = (permissions: WorkspaceContext["permissions"], modules = ["leads", "deals", "quotations", "activities"]) =>
  ({
    permissions,
    role: { is_superuser: false },
    modules,
    fieldPermissions: [],
    accessLevel: "write",
  }) as unknown as WorkspaceContext;

describe("workspace dashboard visibility", () => {
  it("requires both module and permission and does not show a personal leaderboard", () => {
    const view = dashboardView(ctx({ "deals.read": "own", "quotations.read": "all" }, ["deals", "leads"]));
    expect(view).toMatchObject({
      leads: false,
      deals: true,
      quotations: false,
      activities: false,
      scope: "own",
      leaderboard: false,
    });
    expect(dashboardRecentVisible(view, "quotation")).toBe(false);
  });
  it("does not label mixed scopes as team or personal", () => {
    expect(dashboardView(ctx({ "leads.read": "team", "deals.read": "team" })).scope).toBe("team");
    expect(
      dashboardView(ctx({ "leads.read": "own", "quotations.read": "own", "quotations.approve": "team" })).scope,
    ).toBe("mixed");
  });
});

it("supports the ordinary accepted quotation metric when quoted records are visible", () => {
  expect(dashboardView(ctx({ "quotations.read": "own" })).quoteAccepted).toBe(true);
  expect(dashboardView(ctx({ "leads.read": "own" })).quoteAccepted).toBe(false);
});

describe("dashboard deal dependency visibility", () => {
  const withField = (field: string, access: "hidden" | "read") => ({
    ...ctx({ "dashboard.read": "all", "deals.read": "all", "leads.read": "own" }),
    fieldPermissions: [{ entity: "deal", field, access }],
  });
  for (const field of ["currency", "value"]) {
    it(`keeps active counts available while ${field} is hidden`, () => {
      const view = dashboardView(withField(field, "hidden"));
      expect(view).toMatchObject({
        dealActive: true,
        dealValue: false,
        dealPipeline: false,
        dealWon: false,
        dealWeighted: false,
        dealLost: true,
        leads: true,
      });
    });
  }
  it("hides status-dependent metrics, preserving independent areas", () => {
    expect(dashboardView(withField("status", "hidden"))).toMatchObject({
      dealActive: false,
      dealValue: false,
      dealPipeline: false,
      dealWon: false,
      dealWeighted: false,
      dealLost: false,
      leads: true,
    });
  });
  it("separates time-period and stage-dependent groups without suppressing unrelated metrics", () => {
    expect(dashboardView(withField("won_at", "hidden"))).toMatchObject({
      dealActive: true,
      dealValue: true,
      dealPipeline: true,
      dealWon: false,
      dealWeighted: true,
      dealLost: true,
    });
    expect(dashboardView(withField("lost_at", "hidden"))).toMatchObject({ dealWon: true, dealLost: false });
    expect(dashboardView(withField("stage_id", "hidden"))).toMatchObject({
      dealValue: true,
      dealPipeline: false,
      dealWeighted: false,
      dealWon: true,
    });
    expect(dashboardView(withField("probability", "hidden"))).toMatchObject({
      dealPipeline: true,
      dealWeighted: false,
    });
    expect(dashboardView(withField("currency", "read"))).toMatchObject({
      dealValue: true,
      dealPipeline: true,
      dealWon: true,
      dealWeighted: true,
    });
  });
});

it("limits capacity widgets to current dashboard and settings permissions", () => {
  expect(
    permittedDashboardWidgetIds(ctx({ "dashboard.read": "all", "settings.manage": "all" }, ["dashboard", "settings"])),
  ).toContain("subscription-capacity");
  expect(permittedDashboardWidgetIds(ctx({ "dashboard.read": "all" }, ["dashboard", "settings"]))).not.toContain(
    "subscription-capacity",
  );
  expect(permittedDashboardWidgetIds(ctx({ "settings.manage": "all" }, ["dashboard", "settings"]))).toEqual([]);
});

it("limits monthly sales target layout to current all-record reports and deal scope and visible dependencies", () => {
  const permitted = ctx({ "dashboard.read": "all", "reports.read": "all", "deals.read": "all" }, [
    "dashboard",
    "reports",
    "deals",
  ]);
  expect(permittedDashboardWidgetIds(permitted)).toContain("monthly-target");
  for (const key of ["reports.read", "deals.read"] as const) {
    expect(
      permittedDashboardWidgetIds({ ...permitted, permissions: { ...permitted.permissions, [key]: "own" } }),
    ).not.toContain("monthly-target");
  }
  for (const field of [
    "status",
    "value",
    "currency",
    "probability",
    "expected_close_date",
    "won_at",
    "stage_id",
    "pipeline_id",
  ]) {
    expect(
      permittedDashboardWidgetIds({ ...permitted, fieldPermissions: [{ entity: "deal", field, access: "hidden" }] }),
    ).not.toContain("monthly-target");
  }
});
