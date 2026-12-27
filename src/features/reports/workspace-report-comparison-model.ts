import type { workspaceReportRange } from "./workspace-report-range-model";

type Period = NonNullable<ReturnType<typeof workspaceReportRange>>;
export type ReportRow = Record<string, string | number | null>;
const dayMs = 86_400_000;

/** The period of equal length that ends immediately before this one. */
export function previousReportPeriod(period: Period) {
  const start = Date.parse(period.from);
  return {
    from: new Date(start - period.days * dayMs).toISOString(),
    to: new Date(start - 1).toISOString(),
  };
}

const identity = (row: ReportRow, numeric: readonly string[]) =>
  JSON.stringify(
    Object.keys(row)
      .filter((key) => !numeric.includes(key) && key !== "sort_order")
      .sort()
      .map((key) => [key, row[key]]),
  );
const total = (rows: ReportRow[], key: string) =>
  Math.round(rows.reduce((sum, row) => sum + Number(row[key] ?? 0), 0) * 1000) / 1000;

/** Totals for both periods, and the earlier value of every matching row. */
export function compareReportRows(rows: ReportRow[], previous: ReportRow[], numeric: readonly string[], key: string) {
  const before = new Map(previous.map((row) => [identity(row, numeric), Number(row[key] ?? 0)]));
  const current = total(rows, key),
    earlier = total(previous, key);
  return {
    current,
    previous: earlier,
    change: Math.round((current - earlier) * 1000) / 1000,
    relative: earlier > 0 ? (current - earlier) / earlier : null,
    rows: rows.map((row) => before.get(identity(row, numeric)) ?? 0),
  };
}
