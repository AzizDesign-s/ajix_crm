import { describe, expect, it } from "vitest";
import { parseCreatedDateRange, setCreatedDateRange, hasCreatedDateRange } from "@/lib/created-date-range";
const dates = (from: string, through: string) => new URLSearchParams({ createdFrom: from, createdThrough: through });
describe("exact UTC creation range", () => {
  it("includes all of a leap day without rounding timestamps at midnight", () => {
    expect(parseCreatedDateRange(dates("2028-02-29", "2028-02-29"), true)).toEqual({
      ok: true,
      range: {
        from: "2028-02-29",
        through: "2028-02-29",
        start: "2028-02-29T00:00:00.000Z",
        end: "2028-03-01T00:00:00.000Z",
      },
    });
  });
  it("rejects invalid, repeated, overlong or permission-hidden dates", () => {
    for (const p of [
      dates("2027-02-29", "2027-03-01"),
      dates("2028-03-02", "2028-03-01"),
      dates("2028-01-01", "2029-01-01"),
      dates("2028-01-01", ""),
      dates("2028-01-01", "9999-12-31"),
      new URLSearchParams("createdFrom=2028-01-01&createdFrom=2028-01-02&createdThrough=2028-01-03"),
    ])
      expect(parseCreatedDateRange(p, true)).toEqual({ ok: false });
    expect(parseCreatedDateRange(dates("2028-01-01", "2028-12-31"), true).ok).toBe(true);
    expect(parseCreatedDateRange(dates("2028-01-01", "2028-12-31"), false)).toEqual({ ok: false });
    expect(parseCreatedDateRange(new URLSearchParams(), false)).toEqual({ ok: true, range: null });
  });
  it("keeps unrelated group, search and sorting but restarts at page 1", () => {
    const changed = new URLSearchParams(
      setCreatedDateRange("page=4&q=qa&leadMatch=all&sort=created_at", { from: "2028-01-01", through: "2028-02-01" }),
    );
    expect(changed.get("leadMatch")).toBe("all");
    expect(changed.get("q")).toBe("qa");
    expect(changed.get("sort")).toBe("created_at");
    expect(changed.get("page")).toBe("1");
    expect(hasCreatedDateRange(new URLSearchParams(setCreatedDateRange(changed.toString())))).toBe(false);
  });
});
