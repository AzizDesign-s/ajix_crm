import { NextResponse } from "next/server";
import { resolveWorkspace } from "@/lib/auth/workspace";
import { toCsv } from "@/lib/csv";
import { jsonError, requestIdOf } from "@/lib/http";
import { rangeFromParams } from "@/lib/list-params";
import { can } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";

const REPORTS = new Set([
  "leads_by_status",
  "lead_sources",
  "conversion",
  "pipeline",
  "won_lost",
  "sales_performance",
  "forecast",
  "quotations",
  "activities",
  "team_performance",
]);

export async function GET(request: Request, { params }: { params: Promise<{ key: string }> }) {
  const requestId = requestIdOf(request);
  const { key } = await params;
  if (!REPORTS.has(key)) return jsonError(404, "not_found", "Unknown report", requestId);
  const resolution = await resolveWorkspace();
  if (!resolution.ok) return jsonError(resolution.status, "unauthorized", "Sign in required", requestId);
  const ctx = resolution.ctx;
  if (!can(ctx, "reports.export"))
    return jsonError(403, "forbidden", "You do not have permission to export reports.", requestId);
  const url = new URL(request.url);
  const sp = Object.fromEntries(url.searchParams.entries());
  const { from, to } = rangeFromParams(sp, 90);
  const filters = Object.fromEntries(
    [
      ["owner_id", sp.owner],
      ["pipeline_id", sp.pipeline],
      ["source_id", sp.source],
    ].filter(([, v]) => v && /^[0-9a-f-]{36}$/.test(v)),
  );
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("crm_report", {
    p_org: ctx.organization.id,
    p_report: key,
    p_from: from.toISOString(),
    p_to: to.toISOString(),
    p_filters: filters,
  });
  if (error) return jsonError(400, "report_failed", "Report could not be generated.", requestId);
  const rows = ((data as { rows: Record<string, unknown>[] }).rows ?? []) as Record<string, unknown>[];
  await supabase.rpc("log_data_export", {
    p_org: ctx.organization.id,
    p_entity: "report",
    p_rows: rows.length,
    p_filters: { report: key, ...sp },
  });
  const columns = Object.keys(rows[0] ?? {}).map((k) => ({ key: k, label: k }));
  return new NextResponse(toCsv(columns, rows), {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="report-${key}.csv"`,
      "x-request-id": requestId,
    },
  });
}
