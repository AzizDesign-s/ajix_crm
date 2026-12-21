import { PassThrough } from "node:stream";
import ExcelJS from "exceljs";
import { expect, it } from "vitest";

it("round-trips a CRM spreadsheet with Arabic labels and a text phone number", async () => {
  const source = new ExcelJS.Workbook();
  const sheet = source.addWorksheet("╪º┘ä╪│╪¼┘ä╪º╪¬", { views: [{ rightToLeft: true, state: "frozen", ySplit: 1 }] });
  sheet.addRows([
    ["Name", "╪º┘ä┘ç╪º╪¬┘ü", "Total"],
    ["╪┤╪▒┘â╪⌐ ╪¬╪¼╪▒┘è╪¿┘è╪⌐", "0500000000", 125.5],
  ]);
  sheet.getRow(1).font = { bold: true };

  const restored = new ExcelJS.Workbook();
  await restored.xlsx.load(await source.xlsx.writeBuffer());

  const first = restored.worksheets[0];
  expect(first?.views[0]).toMatchObject({ rightToLeft: true, state: "frozen", ySplit: 1 });
  expect(first?.getRow(2).values).toEqual([undefined, "╪┤╪▒┘â╪⌐ ╪¬╪¼╪▒┘è╪¿┘è╪⌐", "0500000000", 125.5]);
  expect(first?.getCell("A1").font.bold).toBe(true);
});

it("preserves ExcelJS streaming reader and writer compatibility", async () => {
  const output = new PassThrough();
  const chunks: Buffer[] = [];
  output.on("data", (chunk: Buffer) => chunks.push(chunk));
  const writer = new ExcelJS.stream.xlsx.WorkbookWriter({ stream: output, useSharedStrings: true });
  writer.addWorksheet("Records").addRow(["Workspace", "Ready"]).commit();
  await writer.commit();

  const input = new PassThrough();
  input.end(Buffer.concat(chunks));
  const reader = new ExcelJS.stream.xlsx.WorkbookReader(input, {
    worksheets: "emit",
    sharedStrings: "cache",
    hyperlinks: "ignore",
    styles: "ignore",
    entries: "ignore",
  });
  const values: ExcelJS.Row["values"][] = [];
  for await (const workbookSheet of reader) {
    for await (const row of workbookSheet) values.push(row.values);
  }
  expect(values).toEqual([[undefined, "Workspace", "Ready"]]);
});
