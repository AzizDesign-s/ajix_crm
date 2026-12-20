import { describe, expect, it } from "vitest";
import { invoiceAging } from "@/features/platform/billing-aging";

describe("invoice aging", () => {
  const now = new Date("2026-03-31T20:00:00.000Z");
  it("uses the UAE date boundary and keeps invoices due today current", () => {
    expect(invoiceAging("current", new Date(now.getTime() - 1))?.start).toBe("2026-03-31");
    expect(invoiceAging("current", now)).toEqual({ key: "current", start: "2026-04-01", end: null });
  });
  it("leaves no gaps between overdue buckets across different months", () => {
    expect(invoiceAging("1-30", now)).toEqual({ key: "1-30", start: "2026-03-02", end: "2026-03-31" });
    expect(invoiceAging("31-60", now)).toEqual({ key: "31-60", start: "2026-01-31", end: "2026-03-01" });
    expect(invoiceAging("61+", now)).toEqual({ key: "61+", start: null, end: "2026-01-30" });
  });
  it("ignores unrecognized URL values", () => {
    expect(invoiceAging(undefined, now)).toBeNull();
    expect(invoiceAging("unsupported", now)).toBeNull();
  });
});
