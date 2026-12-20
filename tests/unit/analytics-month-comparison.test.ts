import { describe, expect, it } from "vitest";
import { latestCompletedMonthComparison } from "@/features/platform/analytics-month-comparison";
const now = new Date("2027-01-31T23:00:00Z");
const row = (month: string, collected = 0) => ({ month, collected, new_organizations: 0 });
describe("completed month comparison", () => {
  it("excludes the current incomplete month including across a year boundary", () => {
    const latest = row("2026-12", 20),
      previous = row("2026-11", 30);
    expect(latestCompletedMonthComparison([row("2027-01", 500), previous, latest], now)).toEqual({ latest, previous });
  });
  it("does not treat a missing or duplicated month as zero", () => {
    expect(latestCompletedMonthComparison([row("2026-12"), row("2026-10")], now)).toBeNull();
    expect(latestCompletedMonthComparison([row("2026-12"), row("2026-12"), row("2026-11")], now)).toBeNull();
  });
});
