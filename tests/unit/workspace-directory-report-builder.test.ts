import { expect, it } from "vitest";
import {
  builderCopy,
  builderChartRows,
  BUILDER_CHART_LIMIT,
  builderMetricCaption,
  customReportDefinition,
  parseCustomReportRows,
} from "@/features/reports/workspace-custom-report-builder-model";

it.each(["contacts_directory", "companies_directory"] as const)(
  "uses count-only directory reports for %s",
  (dataset) => {
    const params = { dataset, metric: "count", from: "2026-12-01", to: "2026-12-31" };
    expect(customReportDefinition(params).run).toEqual({ metrics: ["count"], start: "2026-12-01", end: "2026-12-31" });
    expect(customReportDefinition({ ...params, metric: "total" }).run).toBeNull();
    const rows = {
      truncated: false,
      rows: [
        { label: "active", values: { count: 4 } },
        { label: "archived", values: { count: 2 } },
      ],
    };
    expect(parseCustomReportRows(rows, ["count"], dataset)).toEqual(rows);
    expect(
      parseCustomReportRows(
        { truncated: false, rows: [{ label: "deleted", values: { count: 1 } }] },
        ["count"],
        dataset,
      ),
    ).toBeNull();
    expect(builderMetricCaption(builderCopy("en"), dataset, "count")).toBe(
      dataset === "contacts_directory" ? "Contact count" : "Company count",
    );
  },
);

it("charts only selected numeric metrics from the first bounded loaded groups", () => {
  const rows = Array.from({ length: 15 }, (_, i) => ({ label: "Group " + i, values: { count: i, total: i + 100 } }));
  const chart = builderChartRows(rows, ["count"], (label) => "Localized " + label);
  expect(chart).toHaveLength(BUILDER_CHART_LIMIT);
  expect(chart[0]).toEqual({ group: "Localized Group 0", count: 0 });
  expect(chart[11]).toEqual({ group: "Localized Group 11", count: 11 });
  expect(rows).toHaveLength(15);
});
