import { NextResponse } from "next/server";
import { reportFieldsAllowed, reportUsesLeadSourceFilter } from "@/features/reports/field-visibility";
import { resolveWorkspace } from "@/lib/auth/workspace";
import { toCsv } from "@/lib/csv";
import { jsonError, requestIdOf } from "@/lib/http";
import { orderInvoiceColumns, WORKSPACE_REPORTS } from "@/features/reports/workspace-saved-report-model";
import {
  reportDateParams,
  reportHasDateRange,
  workspaceReportRange,
} from "@/features/reports/workspace-report-range-model";
import { can } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";

const REPORTS = new Set<string>(WORKSPACE_REPORTS);

export async function GET(request: Request, { params }: { params: Promise<{ key: string }> }) {
  const requestId = requestIdOf(request);
  const { key } = await params;
  if (!REPORTS.has(key)) return jsonError(404, "not_found", "Unknown report", requestId);
  const resolution = await resolveWorkspace();
  if (!resolution.ok) return jsonError(resolution.status, "unauthorized", "Sign in required", requestId);
  const ctx = resolution.ctx;
  if (!can(ctx, "reports.export") || !can(ctx, "reports.read"))
    return jsonError(403, "forbidden", "You do not have permission to export reports.", requestId);
  const url = new URL(request.url);
  const format = url.searchParams.get("format") ?? "csv";
  if (!["csv", "xlsx", "pdf"].includes(format))
    return jsonError(400, "invalid_format", "Choose CSV, Excel or PDF.", requestId);
  const sp = Object.fromEntries(url.searchParams.entries());
  const period = workspaceReportRange(reportDateParams(url.searchParams), key, new Date(), ctx.organization.timezone);
  if (!period) return jsonError(400, "invalid_range", "Choose a supported reporting date range.", requestId);
  const filters = Object.fromEntries(
    [
      ["owner_id", sp.owner],
      ["pipeline_id", sp.pipeline],
      ["source_id", reportUsesLeadSourceFilter(key) ? sp.source : undefined],
    ].filter(([, v]) => v && /^[0-9a-f-]{36}$/.test(v)),
  );
  if (!reportFieldsAllowed(ctx, key, Boolean(filters.owner_id), Boolean(filters.source_id)))
    return jsonError(403, "forbidden", "Your role cannot view this report.", requestId);
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("crm_report", {
    p_org: ctx.organization.id,
    p_report: key,
    p_from: period.from,
    p_to: period.to,
    p_filters: filters,
  });
  if (error) return jsonError(400, "report_failed", "Report could not be generated.", requestId);
  const rows = ((data as { rows: Record<string, unknown>[] }).rows ?? []) as Record<string, unknown>[];
  const audit = await supabase.rpc("log_data_export", {
    p_org: ctx.organization.id,
    p_entity: "report",
    p_rows: rows.length,
    p_filters: { report: key, format, ...filters, rangeKind: period.kind, from: period.from, to: period.to },
  });
  if (audit.error) return jsonError(503, "report_failed", "Export audit could not be recorded.", requestId);
  if (format !== "csv") {
    const file = await import("@/features/reports/report-file");
    const locale = sp.lang === "ar" ? ("ar" as const) : ("en" as const);
    const { reportValueNames } = await import("@/features/reports/report-value-names");
    const input = {
      report: key as (typeof WORKSPACE_REPORTS)[number],
      rows,
      period: reportHasDateRange(key) ? `${period.startDate} – ${period.endDate}` : null,
      locale,
      organization: ctx.organization,
      name: await reportValueNames(key, ctx.organization.id, locale),
    };
    const body = format === "xlsx" ? await file.reportWorkbook(input) : await file.reportPdf(input);
    return new NextResponse(body, {
      headers: {
        "content-type":
          format === "xlsx" ? "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" : "application/pdf",
        "content-disposition": `attachment; filename="report-${key}.${format}"`,
        "x-request-id": requestId,
        "cache-control": "private, no-store",
      },
    });
  }
  const columns = orderInvoiceColumns(Object.keys(rows[0] ?? {})).map((k) => ({ key: k, label: k }));
  return new NextResponse(toCsv(columns, rows), {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="report-${key}.csv"`,
      "x-request-id": requestId,
      "cache-control": "private, no-store",
    },
  });
}
