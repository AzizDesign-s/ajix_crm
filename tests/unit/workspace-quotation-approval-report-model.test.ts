import { describe, expect, it } from "vitest";
import {
  builderCopy,
  builderMetricCaption,
  customReportDefinition,
  parseCustomReportRows,
} from "@/features/reports/workspace-custom-report-builder-model";

describe("quotation approval count report", () => {
  it("allows a count over the requested creation dates", () => {
    const definition = customReportDefinition({
      dataset: "quotation_approvals",
      metric: "count",
      from: "2026-12-01",
      to: "2026-12-31",
    });
    expect(definition).toEqual({
      dataset: "quotation_approvals",
      attempted: true,
      run: { metrics: ["count"], start: "2026-12-01", end: "2026-12-31" },
    });
  });
  it("shows the current internal approval status, not customer response status", () => {
    const approved = {
      truncated: false,
      rows: [
        { label: "approved", values: { count: 3 } },
        { label: "pending_approval", values: { count: 4 } },
      ],
    };
    expect(parseCustomReportRows(approved, ["count"], "quotation_approvals")).toEqual(approved);
    const accepted = { truncated: false, rows: [{ label: "accepted", values: { count: 1 } }] };
    expect(parseCustomReportRows(accepted, ["count"], "quotation_approvals")).toBeNull();
  });
  it("uses a specific quotation count caption rather than the lead caption", () => {
    const en = builderCopy("en");
    const ar = builderCopy("ar");
    expect(builderMetricCaption(en, "quotation_approvals", "count")).toBe(en.quotationCount);
    expect(builderMetricCaption(ar, "quotation_approvals", "count")).toBe(ar.quotationCount);
  });
});
