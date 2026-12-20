import { describe, expect, it } from "vitest";
import { ticketAge } from "@/features/support/ticket-age";

describe("ticket age", () => {
  const opened = "2026-12-19T09:00:00Z";
  const base = Date.parse(opened);
  it("uses time elapsed since opening rather than a fabricated SLA", () => {
    expect(ticketAge(opened, base + 59 * 60000)).toEqual({ value: 59, unit: "minute" });
    expect(ticketAge(opened, base + 60 * 60000)).toEqual({ value: 1, unit: "hour" });
    expect(ticketAge(opened, base + 24 * 60 * 60000)).toEqual({ value: 1, unit: "day" });
  });
  it("does not report a duration for invalid or future timestamps", () => {
    expect(ticketAge("invalid", base)).toBeNull();
    expect(ticketAge(opened, base - 1)).toBeNull();
  });
});
