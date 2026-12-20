import { describe, expect, it } from "vitest";
import { analyticsDateRange } from "@/features/platform/analytics-date-range";
const now = new Date("2027-02-01T00:00:00Z");
describe("analytics range", () => {
  it("keeps exact matching invoice currency and inclusive dates", () => {
    expect(analyticsDateRange({ from: "2026-12-01", through: "2026-12-01", currency: "USD" }, now)).toMatchObject({
      state: "valid",
      rpc: { p_from: "2026-12-01", p_through: "2026-12-01", p_currency: "USD" },
    });
  });
  it("rejects duplicates and invalid, reversed, future, or overlong dates", () => {
    for (const query of [
      "from=2027-02-02&through=2027-02-03",
      "from=2027-01-02&through=2027-01-01",
      "from=2026-02-30&through=2026-12-01",
      "from=2025-01-01&through=2027-01-01",
      "from=2027-01-01&from=2027-01-02&through=2027-02-01",
    ]) {
      expect(analyticsDateRange(new URLSearchParams(query), now).state).toBe("invalid");
    }
  });
});

it("allows only known metrics and preserves selection in the export query", () => {
  const input = analyticsDateRange(new URLSearchParams("from=2026-12-01&through=2026-12-01&metric=collected"), now);
  expect(input).toMatchObject({
    state: "valid",
    metrics: ["collected"],
    query: expect.stringContaining("metric=collected"),
  });
  expect(analyticsDateRange(new URLSearchParams("from=2026-12-01&through=2026-12-01&metric=unknown"), now).state).toBe(
    "invalid",
  );
});
