import { describe, expect, it } from "vitest";
import { reportMonthLabel, reportMonths } from "../../src/features/platform/reporting";

describe("platform reporting", () => {
  it("allows only the periods supported by the report and download", () => {
    expect(["3", "6", "12", "24"].map(reportMonths)).toEqual([3, 6, 12, 24]);
    expect([null, "", "0", "365", "24x", "06"].map(reportMonths)).toEqual([12, 12, 12, 12, 12, 12]);
  });
  it("renders the calendar bucket without shifting to the previous month", () => {
    expect(reportMonthLabel("2026-01", "en")).toBe("Jan 26");
    expect(reportMonthLabel("2026-13", "en")).toBe("2026-13");
  });
});
