import { describe, expect, it } from "vitest";
import { dashboardActions } from "@/features/platform/dashboard-action-model";

const data = { renewals: [{}, {}], revenue: { overdue: 19 }, health: { open_tickets: 0 } };

describe("dashboard action center", () => {
  it("only includes queues the current reader can access", () => {
    expect(dashboardActions({ permissions: ["dashboard.read"] }, data)).toEqual([]);
    expect(
      dashboardActions({ permissions: ["support.read", "billing.read"] }, data).map((x) => [x.key, x.value]),
    ).toEqual([
      ["overdue", 19],
      ["support", 0],
    ]);
  });
  it("distinguishes unknown status and zero and links each counted job status", () => {
    const items = dashboardActions({ permissions: ["platform.all"] }, data);
    expect(items.map((x) => x.value)).toEqual([2, 19, 0, null]);
    expect(items[3]?.destinations.map((x) => x.href)).toEqual([
      "/admin/integrations?tab=jobs&status=failed",
      "/admin/integrations?tab=jobs&status=dead",
    ]);
  });
});
