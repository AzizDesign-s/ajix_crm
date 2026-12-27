import "server-only";
import { getTranslations } from "next-intl/server";

type Input = {
  title: string;
  organization: string;
  locale: "en" | "ar";
  columns: { key: string; label: string }[];
  rows: Record<string, unknown>[];
};
const stamp = (locale: "en" | "ar", timeZone: string) =>
  new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short", timeZone }).format(new Date());

/** Text is stored as plain strings, so a value starting with "=" can never run as a formula. */
function cellValue(value: unknown) {
  if (value === null || value === undefined || value === "") return null;
  return typeof value === "number" ? value : typeof value === "object" ? JSON.stringify(value) : String(value);
}

export async function recordWorkbook({ title, locale, columns, rows }: Input): Promise<Uint8Array<ArrayBuffer>> {
  const { Workbook } = await import("exceljs");
  const workbook = new Workbook();
  const sheet = workbook.addWorksheet(title.replace(/[\\/*?:[\]]/g, " ").slice(0, 31), {
    views: [{ state: "frozen", ySplit: 1, rightToLeft: locale === "ar" }],
  });
  sheet.addRow(columns.map((column) => column.label)).font = { bold: true };
  for (const row of rows) sheet.addRow(columns.map(({ key }) => cellValue(row[key])));
  columns.forEach((column, index) => {
    sheet.getColumn(index + 1).width = Math.max(14, Math.min(40, column.label.length + 8));
  });
  return new Uint8Array(await workbook.xlsx.writeBuffer());
}

/** Several plain tables in one file, one sheet each. */
export async function multiSheetWorkbook(
  sheets: { name: string; header: string[]; rows: Record<string, unknown>[] }[],
): Promise<Uint8Array<ArrayBuffer>> {
  const { Workbook } = await import("exceljs");
  const workbook = new Workbook();
  for (const { name, header, rows } of sheets) {
    const sheet = workbook.addWorksheet(name, { views: [{ state: "frozen", ySplit: 1 }] });
    sheet.addRow(header).font = { bold: true };
    for (const row of rows) sheet.addRow(header.map((key) => cellValue(row[key])));
    header.forEach((label, index) => {
      sheet.getColumn(index + 1).width = Math.max(14, Math.min(40, label.length + 8));
    });
  }
  return new Uint8Array(await workbook.xlsx.writeBuffer());
}

export async function recordPdf(input: Input & { timezone: string }): Promise<Uint8Array<ArrayBuffer>> {
  const { renderReportPdf } = await import("@/lib/pdf/report");
  const t = await getTranslations({ locale: input.locale, namespace: "recordExport" });
  return new Uint8Array(
    await renderReportPdf({
      locale: input.locale,
      title: input.title,
      organization: input.organization,
      period: t("filePrepared", { count: input.rows.length, at: stamp(input.locale, input.timezone) }),
      footer: t("fileFooter"),
      columns: input.columns.map(({ label }) => ({ label, numeric: false })),
      rows: input.rows.map((row) =>
        input.columns.map(({ key }) =>
          row[key] === null || row[key] === undefined || row[key] === "" ? "—" : String(row[key]),
        ),
      ),
    }),
  );
}
