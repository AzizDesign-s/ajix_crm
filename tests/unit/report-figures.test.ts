import { describe, expect, it } from "vitest";
import { addableColumns, columnTotal, reportGroups } from "@/features/reports/report-figures-model";
import { suggestedBuilderDates } from "@/features/reports/workspace-custom-report-builder-model";
import { WORKSPACE_REPORTS } from "@/features/reports/workspace-saved-report-model";

describe("report figures", () => {
  it("never adds rates, averages or overlapping counts", () => {
    expect(addableColumns("sales_performance", ["win_rate", "won_count", "won_value", "avg_days_to_win"])).toEqual([
      "won_count",
      "won_value",
    ]);
    expect(addableColumns("product_performance", ["quoted", "accepted", "quantity"])).toEqual(["quantity"]);
    expect(addableColumns("won_lost", ["count", "value"])).toEqual(["count"]);
  });
  it("adds decimals without drift and treats missing values as zero", () => {
    expect(columnTotal([{ value: 0.1 }, { value: 0.2 }, { value: null }], "value")).toBe(0.3);
  });
  it("lists every report exactly once", () => {
    expect(Object.values(reportGroups).flat().sort()).toEqual([...WORKSPACE_REPORTS].sort());
  });
  it("suggests the last 30 days, both ends included", () => {
    expect(suggestedBuilderDates(new Date("2026-03-01T10:00:00Z"))).toEqual({ start: "2026-01-31", end: "2026-03-01" });
  });
});
