import { describe, expect, it } from "vitest";
import {
  customReportDefinition,
  parseCustomReportRows,
} from "@/features/reports/workspace-custom-report-builder-model";
describe("bounded custom report definitions", () => {
  it("requires real dates and allowed unique metrics and does not invent a default run", () => {
    const dates = { from: "2026-01-01", to: "2026-12-31" };
    expect(customReportDefinition({ dataset: "leads" })).toMatchObject({ attempted: false, run: null });
    expect(customReportDefinition({ dataset: "activities", metric: ["overdue", "total"], ...dates }).run).toEqual({
      metrics: ["overdue", "total"],
      start: "2026-01-01",
      end: "2026-12-31",
    });
    expect(customReportDefinition({ dataset: "leads", metric: "count", ...dates, to: "2027-01-01" }).run).toBeNull();
    expect(customReportDefinition({ dataset: "leads", metric: ["count", "count"], ...dates }).run).toBeNull();
    expect(customReportDefinition({ dataset: "leads", metric: "total", ...dates }).run).toBeNull();
  });
  it("accepts only exact nonnegative aggregate metric payloads", () => {
    const response = { rows: [{ label: "Task", values: { total: 4 } }], truncated: false };
    expect(parseCustomReportRows(response, ["total"])).toEqual(response);
    expect(parseCustomReportRows(response, ["completed"])).toBeNull();
    expect(parseCustomReportRows({ ...response, bonus: [] }, ["total"])).toBeNull();
    expect(
      parseCustomReportRows({ rows: [{ label: "Task", values: { total: null } }], truncated: false }, ["total"]),
    ).toBeNull();
  });
});
