import { describe, expect, it } from "vitest";
import { analyticsDrilldownResult } from "@/features/platform/analytics-drilldown-model";

describe("analytics drill-down contract", () => {
  const base = { workspaces: null, packages: [], churn: { cancel: 1, graceExpired: 2 } };
  it("distinguishes restricted workspace data from a successfully loaded empty breakdown", () => {
    expect(analyticsDrilldownResult.parse(base).workspaces).toBeNull();
    expect(analyticsDrilldownResult.parse({ ...base, workspaces: [] }).workspaces).toEqual([]);
  });

  it("exposes only recognized churn counts, not arbitrary reasons or notes", () => {
    const output = analyticsDrilldownResult.parse({ ...base, churn: { ...base.churn, note: "untrusted detail" } });
    expect(output.churn).toEqual({ cancel: 1, graceExpired: 2 });
    expect(analyticsDrilldownResult.safeParse({ ...base, churn: { cancel: -1, graceExpired: 2 } }).success).toBe(false);
  });
});
