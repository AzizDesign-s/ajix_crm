import { getTranslations } from "next-intl/server";
import { NextResponse } from "next/server";
import {
  canExportDashboardSummary,
  dashboardFileRows,
  dashboardSummaryRows,
} from "@/features/dashboard/workspace-dashboard-summary-export";
import { resolveWorkspace } from "@/lib/auth/workspace";
import { toCsv } from "@/lib/csv";
import { jsonError, requestIdOf } from "@/lib/http";
import { rangeFromParams } from "@/lib/list-params";
import { zonedDate } from "@/lib/zoned-day";
import { createClient } from "@/lib/supabase/server";

export async function GET(request: Request) {
  const requestId = requestIdOf(request);
  const resolution = await resolveWorkspace();
  if (!resolution.ok) return jsonError(resolution.status, "unauthorized", "Sign in required", requestId);
  const ctx = resolution.ctx;
  if (!canExportDashboardSummary(ctx))
    return jsonError(403, "forbidden", "You do not have permission to export the dashboard.", requestId);
  const raw = new URL(request.url).searchParams.get("range") ?? "90";
  if (!["7", "30", "90", "365"].includes(raw))
    return jsonError(400, "invalid_range", "Choose a supported reporting period.", requestId);
  const search = new URL(request.url).searchParams;
  const format = search.get("format") ?? "csv";
  if (!["csv", "xlsx", "pdf"].includes(format))
    return jsonError(400, "invalid_format", "Choose CSV, Excel or PDF.", requestId);
  const period = rangeFromParams({ range: raw }, 90);
  const from = period.from.toISOString(),
    to = period.to.toISOString();
  const db = await createClient();
  const response = await db.rpc("crm_dashboard", { p_org: ctx.organization.id, p_from: from, p_to: to });
  if (response.error || !response.data)
    return jsonError(503, "report_failed", "Dashboard could not be loaded.", requestId);
  if (format !== "csv") {
    const locale = search.get("lang") === "ar" ? ("ar" as const) : ("en" as const);
    const [labels, extras] = await Promise.all([
      getTranslations({ locale, namespace: "dashboard" }),
      getTranslations({ locale, namespace: "reportExtras" }),
    ]);
    const fileRows = dashboardFileRows(ctx, response.data, {
      label: (key) => labels(key as "title"),
      window: (key) => extras(`window.${key}`),
    });
    if (!fileRows.length) return jsonError(409, "report_unavailable", "Nothing on the dashboard to export.", requestId);
    const logged = await db.rpc("log_data_export", {
      p_org: ctx.organization.id,
      p_entity: "report",
      p_rows: fileRows.length,
      p_filters: { report: "dashboard", format, days: period.days, from, to },
    });
    if (logged.error) return jsonError(503, "report_failed", "Export audit could not be recorded.", requestId);
    const file = await import("@/features/reports/report-file");
    const input = {
      report: "dashboard" as const,
      rows: fileRows,
      period: `${zonedDate(from, ctx.organization.timezone)} – ${zonedDate(to, ctx.organization.timezone)}`,
      locale,
      organization: ctx.organization,
    };
    return new NextResponse(format === "xlsx" ? await file.reportWorkbook(input) : await file.reportPdf(input), {
      headers: {
        "content-type":
          format === "xlsx" ? "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" : "application/pdf",
        "content-disposition": `attachment; filename="dashboard.${format}"`,
        "cache-control": "private, no-store",
        "x-request-id": requestId,
      },
    });
  }
  const rows = dashboardSummaryRows(ctx, response.data).map((row) => ({
    ...row,
    from: row.window === "selected_period" ? from : "",
    through: to,
  }));
  if (!rows.length)
    return jsonError(409, "report_unavailable", "No authorized dashboard counts are available.", requestId);
  const audit = await db.rpc("log_data_export", {
    p_org: ctx.organization.id,
    p_entity: "report",
    p_rows: rows.length,
    p_filters: { report: "dashboard_summary_counts", days: period.days, from, to },
  });
  if (audit.error) return jsonError(503, "report_failed", "Export audit could not be recorded.", requestId);
  return new NextResponse(
    toCsv(
      ["metric", "count", "window", "from", "through"].map((key) => ({ key, label: key })),
      rows,
    ),
    {
      headers: {
        "content-type": "text/csv; charset=utf-8",
        "content-disposition": "attachment; filename=dashboard-summary.csv",
        "cache-control": "private, no-store",
        "x-request-id": requestId,
      },
    },
  );
}
