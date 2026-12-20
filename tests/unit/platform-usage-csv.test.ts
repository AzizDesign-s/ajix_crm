import { expect, it } from "vitest";
import { usageCsv } from "@/features/platform/platform-usage-csv";

it("preserves numeric values, blank limits, Arabic and CSV quoting without activating spreadsheet formulas", () => {
  expect(
    usageCsv([
      ["Workspace", "Seats", "Limit"],
      ['عربي, "Test"', 0, null],
      [" \t=1+1", 42, 50],
    ]),
  ).toBe('\uFEFF"Workspace","Seats","Limit"\r\n"عربي, ""Test""","0",""\r\n"\' \t=1+1","42","50"\r\n');
});
