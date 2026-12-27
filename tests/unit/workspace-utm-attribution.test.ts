import { describe, expect, it } from "vitest";
import { attributionSummary } from "@/features/marketing/workspace-utm-attribution-model";
describe("fixed UTM attribution vocabulary", () => {
  it("accepts only bounded known categories and excludes raw values", () => {
    const summary = {
      from_day: "2026-12-01",
      to_day: "2026-12-30",
      truncated: false,
      rows: [{ source: "google", medium: "paid_click", count: 1 }],
    };
    expect(attributionSummary.safeParse(summary).success).toBe(true);
    expect(
      attributionSummary.safeParse({
        ...summary,
        rows: [{ source: "https://example.invalid", medium: "paid_click", count: 1 }],
      }).success,
    ).toBe(false);
    expect(
      attributionSummary.safeParse({ ...summary, rows: [{ ...summary.rows[0], url: "https://example.invalid" }] })
        .success,
    ).toBe(false);
    expect(attributionSummary.safeParse({ ...summary, rows: Array(26).fill(summary.rows[0]) }).success).toBe(false);
  });
});
