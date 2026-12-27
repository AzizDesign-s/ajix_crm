import { getTranslations } from "next-intl/server";
import { NextResponse } from "next/server";
import {
  availableMarketingDimensions,
  marketingColumns,
  marketingPeriod,
} from "@/features/marketing/marketing-report-model";
import { marketingGroupLabel, readMarketingReport, workspaceToday } from "@/features/marketing/marketing-report-read";
import { resolveWorkspace } from "@/lib/auth/workspace";
import { toCsv } from "@/lib/csv";
import { jsonError, requestIdOf } from "@/lib/http";
import { can } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";

export async function GET(request: Request) {
  const requestId = requestIdOf(request);
  const resolution = await resolveWorkspace();
  if (!resolution.ok) return jsonError(resolution.status, "unauthorized", "Sign in required", requestId);
  const ctx = resolution.ctx;
  const query = new URL(request.url).searchParams;
  const dimension = availableMarketingDimensions(ctx).find((key) => key === query.get("by"));
  if (!dimension || !can(ctx, "reports.read") || !can(ctx, "reports.export"))
    return jsonError(403, "forbidden", "You do not have permission to export this report.", requestId);
  const period = marketingPeriod(
    query.get("from") ?? undefined,
    query.get("to") ?? undefined,
    workspaceToday(ctx.organization.timezone),
  );
  if (!period) return jsonError(400, "invalid_range", "Choose up to 366 days.", requestId);
  const report = await readMarketingReport(ctx, dimension, period);
  if (!report) return jsonError(503, "report_failed", "The report could not be loaded.", requestId);
  const locale = query.get("lang") === "ar" ? "ar" : "en";
  const [t, label] = await Promise.all([
    getTranslations({ locale, namespace: "marketingReport" }),
    marketingGroupLabel(dimension, locale),
  ]);
  const audit = await (
    await createClient()
  ).rpc("log_data_export", {
    p_org: ctx.organization.id,
    p_entity: "report",
    p_rows: report.rows.length,
    p_filters: { report: "marketing", by: dimension, ...period },
  });
  if (audit.error) return jsonError(503, "report_failed", "Export audit could not be recorded.", requestId);
  const columns = [
    { key: "label", label: t(`by.${dimension}`) },
    ...marketingColumns(report.rows).map((key) => ({
      key,
      label: key === "won_value" ? `${t("column.won_value")} (${report.currency})` : t(`column.${key}`),
    })),
  ];
  return new NextResponse(
    toCsv(
      columns,
      report.rows.map((row) => ({ ...row, label: label(row.label) })),
    ),
    {
      headers: {
        "content-type": "text/csv; charset=utf-8",
        "content-disposition": `attachment; filename="marketing-${dimension}.csv"`,
        "x-request-id": requestId,
        "cache-control": "private, no-store",
      },
    },
  );
}
