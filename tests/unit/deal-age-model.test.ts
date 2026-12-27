import { describe, expect, it } from "vitest";
import { openDealAgeDays, parseDealAgeFilter } from "@/features/deals/deal-age-model";

const now = Date.parse("2026-12-26T06:00:00.000Z");

describe("open deal age", () => {
  it("counts elapsed whole days, excluding closed, future or invalid records", () => {
    expect(openDealAgeDays("open", "2026-12-19T06:00:00.000Z", now)).toBe(7);
    expect(openDealAgeDays("open", "2026-12-19T06:00:00.001Z", now)).toBe(6);
    expect(openDealAgeDays("open", "2026-12-26T06:00:00.000Z", now)).toBe(0);
    for (const status of ["won", "lost", null])
      expect(openDealAgeDays(status, "2026-12-19T06:00:00.000Z", now)).toBeNull();
    for (const date of ["invalid", "2026-12-26T06:00:01.000Z", null])
      expect(openDealAgeDays("open", date, now)).toBeNull();
  });
  it("shares inclusive thresholds between list and export; rejects duplicate, hidden and invalid filters", () => {
    expect(parseDealAgeFilter(new URLSearchParams("ageMin=7"), true, now)).toEqual({
      ok: true,
      threshold: "7",
      cutoff: "2026-12-19T06:00:00.000Z",
    });
    for (const raw of ["ageMin=0", "ageMin=7&ageMin=30", "ageMin="]) {
      expect(parseDealAgeFilter(new URLSearchParams(raw), true, now)).toEqual({ ok: false });
    }
    expect(parseDealAgeFilter(new URLSearchParams("ageMin=30"), false, now)).toEqual({ ok: false });
    expect(parseDealAgeFilter(new URLSearchParams(), false, now)).toEqual({ ok: true, cutoff: null });
  });
});
