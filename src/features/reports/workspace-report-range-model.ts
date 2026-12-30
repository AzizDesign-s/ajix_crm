import { zonedDate, zonedDayStart } from "@/lib/zoned-day";
import { WORKSPACE_REPORT_RANGES, WORKSPACE_REPORTS } from "./workspace-saved-report-model";
const dayMs = 86400000;
export const reportMaxCustomDays = 365;
type Params = Record<string, string | string[] | undefined>;
export function reportHasDateRange(report: string) {
  return report !== "pipeline" && report !== "forecast" && report !== "employee_workload";
}
function validDate(date: unknown): date is string {
  if (typeof date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(date) || date.startsWith("0000")) return false;
  const parsed = new Date(date + "T00:00:00Z");
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === date;
}
/** Days start and end at midnight in the organization's own time zone. */
export function workspaceReportRange(params: Params, report: string, now = new Date(), timezone = "UTC") {
  const { range, from, to } = params;
  if (range === "custom") {
    if (!reportHasDateRange(report) || !validDate(from) || !validDate(to)) return null;
    const days = Math.floor((Date.parse(to + "T00:00:00.000Z") - Date.parse(from + "T00:00:00.000Z")) / dayMs) + 1;
    if (days < 1 || days > reportMaxCustomDays) return null;
    return {
      kind: "custom",
      from: new Date(zonedDayStart(from, timezone)).toISOString(),
      // The last microsecond the database can hold on that day.
      to: new Date(zonedDayStart(to, timezone, 1) - 1).toISOString().replace("Z", "999Z"),
      days,
      startDate: from,
      endDate: to,
    } as const;
  }
  const rolling = range === undefined ? 90 : WORKSPACE_REPORT_RANGES.find((value) => String(value) === range);
  if (!rolling || from !== undefined || to !== undefined) return null;
  const start = new Date(now.getTime() - rolling * dayMs);
  return {
    kind: "rolling",
    from: start.toISOString(),
    to: now.toISOString(),
    days: rolling,
    startDate: zonedDate(start, timezone),
    endDate: zonedDate(now, timezone),
  } as const;
}
export function reportDateParams(params: URLSearchParams): Params {
  return Object.fromEntries(
    ["range", "from", "to"].flatMap((key) => {
      const values = params.getAll(key);
      return values.length ? [[key, values.length === 1 ? values[0] : values]] : [];
    }),
  );
}

export function savedCustomReportHref(report: string, from: unknown, to: unknown) {
  if (!WORKSPACE_REPORTS.some((kind) => kind === report) || typeof from !== "string" || typeof to !== "string")
    return null;
  const range = workspaceReportRange({ range: "custom", from, to }, report);
  return range ? "/app/reports?" + new URLSearchParams({ report, range: "custom", from, to }).toString() : null;
}
