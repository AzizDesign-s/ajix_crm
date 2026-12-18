import { describe, expect, it } from "vitest";
import { csvCell, toCsv } from "@/lib/csv";
import { mapAndValidateRow, phoneTail, suggestMapping } from "@/lib/import";

describe("csv export", () => {
  it("neutralises spreadsheet formulas", () => {
    expect(csvCell('=HYPERLINK("x")')).toBe(`"'=HYPERLINK(""x"")"`);
    expect(csvCell("+971")).toBe("'+971");
    expect(csvCell("@SUM")).toBe("'@SUM");
  });
  it("quotes separators and starts with a BOM for Excel", () => {
    const csv = toCsv([{ key: "a", label: "A" }], [{ a: "x,y" }]);
    expect(csv.charCodeAt(0)).toBe(0xfeff);
    expect(csv).toContain('"x,y"');
  });
});

describe("import mapping", () => {
  it("suggests fields from common header aliases", () => {
    const m = suggestMapping("lead", ["First Name", "E-mail", "Mobile", "Unknown"]);
    expect(m["First Name"]).toBe("first_name");
    expect(m.Unknown).toBeUndefined();
  });
  it("splits full names and validates rows", () => {
    const ok = mapAndValidateRow(
      "lead",
      { Name: "Sara Al Mansoori", Email: "SARA@EXAMPLE.COM" },
      { Name: "first_name", Email: "email" },
    );
    expect(ok.errors).toEqual([]);
    expect(ok.data).toMatchObject({ first_name: "Sara", last_name: "Al Mansoori", email: "sara@example.com" });
    const bad = mapAndValidateRow("lead", { Email: "nope" }, { Email: "email" });
    expect(bad.errors.length).toBeGreaterThan(0);
  });
  it("matches phone numbers by their last nine digits", () => {
    expect(phoneTail("+971 50 123 4567")).toBe(phoneTail("050-123-4567"));
  });
});
