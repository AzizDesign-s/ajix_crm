import { describe, expect, it } from "vitest";
import {
  savedAnalyticsDefinition,
  savedAnalyticsReportPath,
  savedAnalyticsState,
} from "@/features/platform/analytics-saved-report-model";

const definition = {
  from: "2025-01-01",
  through: "2025-01-31",
  currency: "AED",
  metrics: ["invoiced", "collected"] as const,
};

describe("private Analytics saved report definitions", () => {
  it("opens the custom report with its exact range, currency and repeated metric settings", () => {
    const parsed = savedAnalyticsDefinition.parse(definition);
    expect(savedAnalyticsReportPath(parsed)).toBe(
      "/admin/analytics/range?from=2025-01-01&through=2025-01-31&currency=AED&metric=invoiced&metric=collected",
    );
  });
  it("rejects unapproved metrics, duplicate metrics, extra fields and invalid ranges", () => {
    expect(savedAnalyticsDefinition.safeParse({ ...definition, metrics: ["profit"] }).success).toBe(false);
    expect(savedAnalyticsDefinition.safeParse({ ...definition, metrics: ["invoiced", "invoiced"] }).success).toBe(
      false,
    );
    expect(savedAnalyticsDefinition.safeParse({ ...definition, total: 100 }).success).toBe(false);
    expect(savedAnalyticsDefinition.safeParse({ ...definition, through: "2027-01-01" }).success).toBe(false);
  });
  it("bounds reports and won't accept other user or result attributes", () => {
    const report = { name: "January", definition };
    expect(savedAnalyticsState.safeParse({ revision: 0, reports: [report] }).success).toBe(true);
    expect(savedAnalyticsState.safeParse({ revision: 0, reports: [report], user_id: "fake" }).success).toBe(false);
    expect(
      savedAnalyticsState.safeParse({
        revision: 0,
        reports: Array.from({ length: 6 }, (_, i) => ({ ...report, name: "Report " + i })),
      }).success,
    ).toBe(false);
  });
});
