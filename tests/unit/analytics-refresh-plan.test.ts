import { describe, expect, it } from "vitest";
import { previewAnalyticsRefresh } from "@/features/platform/analytics-refresh-plan";
describe("report refresh preview", () => {
  it("does not calculate a run until requested", () => {
    expect(previewAnalyticsRefresh({ frequency: "daily", enabled: false })).toEqual({
      frequency: "daily",
      enabled: false,
    });
    expect(previewAnalyticsRefresh({ frequency: "hourly", enabled: true })).toBeNull();
  });
  it("uses only complete UTC days", () => {
    const now = new Date("2026-12-31T12:00:00Z");
    expect(previewAnalyticsRefresh({ frequency: "daily", enabled: true }, now)).toMatchObject({
      next: "2027-01-01T00:00:00.000Z",
      from: "2026-12-31",
      through: "2026-12-31",
    });
    expect(previewAnalyticsRefresh({ frequency: "weekly", enabled: true }, now)).toMatchObject({
      next: "2027-01-04T00:00:00.000Z",
      from: "2026-12-28",
      through: "2027-01-03",
    });
  });
});
