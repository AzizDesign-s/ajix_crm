import "server-only";
import { getTranslations } from "next-intl/server";
import { formatCurrency, formatNumber } from "@/lib/utils";
import { INVOICE_VALUE_COLUMNS, orderInvoiceColumns, type WORKSPACE_REPORTS } from "./workspace-saved-report-model";

export const REPORT_CURRENCY_COLUMNS = new Set([
  "value",
  "weighted_value",
  "won_value",
  "accepted_value",
  ...INVOICE_VALUE_COLUMNS,
]);
const isNumber = (value: unknown) =>
  typeof value === "number" || (typeof value === "string" && /^-?\d+(\.\d+)?$/.test(value));

type Input = {
  report: (typeof WORKSPACE_REPORTS)[number] | "dashboard";
  rows: Record<string, unknown>[];
  period: string | null;
  locale: "en" | "ar";
  organization: { name: string; currency: string };
  /** Turns stored codes into the text a reader should see. */
  name?: (column: string, value: string) => string;
};

async function table({ report, rows, period, locale }: Input) {
  const t = await getTranslations({ locale, namespace: "reports" });
  const tx = await getTranslations({ locale, namespace: "reportExtras" });
  const keys = orderInvoiceColumns(Object.keys(rows[0] ?? {}).filter((key) => key !== "sort_order"));
  return {
    title: report === "dashboard" ? tx("dashboardFile") : t(report),
    period: period ? tx("filePeriod", { period }) : tx("fileSnapshot"),
    footer: tx("fileFooter"),
    columns: keys.map((key) => ({
      key,
      label: tx.has(`column.${key}`) ? tx(`column.${key}` as "column.label") : key.replace(/_/g, " "),
      numeric: key !== "label" && rows.some((row) => isNumber(row[key])),
    })),
  };
}

export async function reportWorkbook(input: Input): Promise<Uint8Array<ArrayBuffer>> {
  const { Workbook } = await import("exceljs");
  const { title, period, columns } = await table(input);
  const workbook = new Workbook();
  const sheet = workbook.addWorksheet(title.replace(/[\\/*?:[\]]/g, " ").slice(0, 31), {
    views: [{ state: "frozen", ySplit: 4, rightToLeft: input.locale === "ar" }],
  });
  sheet.addRow([title]).font = { bold: true, size: 14 };
  sheet.addRow([`${input.organization.name} · ${period}`]);
  sheet.addRow([]);
  sheet.addRow(columns.map((column) => column.label)).font = { bold: true };
  for (const row of input.rows)
    // Text cells are stored as plain strings, so a name starting with "=" can never run as a formula.
    sheet.addRow(
      columns.map(({ key, numeric }) => {
        const value = row[key];
        return value === null || value === undefined
          ? null
          : numeric && isNumber(value)
            ? Number(value)
            : (input.name?.(key, String(value)) ?? String(value));
      }),
    );
  columns.forEach((column, index) => {
    const target = sheet.getColumn(index + 1);
    target.width = Math.max(16, Math.min(38, column.label.length + 8));
    if (REPORT_CURRENCY_COLUMNS.has(column.key)) target.numFmt = `#,##0.00 "${input.organization.currency}"`;
  });
  return new Uint8Array(await workbook.xlsx.writeBuffer());
}

export async function reportPdf(input: Input): Promise<Uint8Array<ArrayBuffer>> {
  const { renderReportPdf } = await import("@/lib/pdf/report");
  const { title, period, footer, columns } = await table(input);
  const show = (key: string, value: unknown) =>
    value === null || value === undefined
      ? "—"
      : REPORT_CURRENCY_COLUMNS.has(key)
        ? formatCurrency(Number(value), input.organization.currency, input.locale)
        : key !== "label" && isNumber(value)
          ? formatNumber(Number(value), input.locale)
          : (input.name?.(key, String(value)) ?? String(value));
  return new Uint8Array(
    await renderReportPdf({
      locale: input.locale,
      title,
      organization: input.organization.name,
      period,
      footer,
      columns,
      rows: input.rows.map((row) => columns.map(({ key }) => show(key, row[key]))),
    }),
  );
}
