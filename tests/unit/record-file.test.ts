import { Workbook } from "exceljs";
import { expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
vi.mock("next-intl/server", () => ({ getTranslations: async () => (key: string) => key }));
import { recordPdf, recordWorkbook } from "@/lib/record-file";

const input = {
  title: "Deals: [Q4]/2026",
  organization: "Falcon",
  columns: [
    { key: "name", label: "الاسم" },
    { key: "value", label: "القيمة" },
  ],
  rows: [
    { name: "=HYPERLINK(1)", value: 1250.5 },
    { name: "فيلا الريم", value: null },
  ],
};
it("writes a readable workbook with formulas kept as text", async () => {
  const book = new Workbook();
  await book.xlsx.load((await recordWorkbook({ ...input, locale: "ar" })).buffer as never);
  const sheet = book.worksheets[0]!;
  expect(sheet.views[0]).toMatchObject({ rightToLeft: true });
  expect(sheet.getCell("A2").value).toBe("=HYPERLINK(1)");
  expect(sheet.getCell("A2").formula).toBeUndefined();
  expect(sheet.getCell("B2").value).toBe(1250.5);
  expect(sheet.getCell("A3").value).toBe("فيلا الريم");
}, 20_000);
it.each(["en", "ar"] as const)(
  "writes a PDF in %s",
  async (locale) => {
    const file = await recordPdf({ ...input, locale, timezone: "Asia/Dubai" });
    expect(new TextDecoder().decode(file.slice(0, 5))).toBe("%PDF-");
    expect(file.length).toBeGreaterThan(2000);
  },
  30_000,
);
