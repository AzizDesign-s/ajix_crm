import { NextResponse } from "next/server";
import { getTranslations } from "next-intl/server";
import { publicEnv } from "@/config/env";
import { getAllPipelines, getLeadSources, getLeadStatuses, memberNameMap } from "@/features/crm/lookups";
import { getAccessSummary } from "@/lib/auth/session";
import { resolveWorkspace } from "@/lib/auth/workspace";
import { EXPORT_TYPES } from "@/lib/export-format";
import { FULL_EXPORT_SHEETS, fullExportTable, MAX_FULL_EXPORT_ROWS } from "@/lib/full-workspace-export";
import { jsonError, requestIdOf } from "@/lib/http";
import { logger } from "@/lib/logger";
import { multiSheetWorkbook } from "@/lib/record-file";
import { rateLimit } from "@/lib/security/rate-limit";
import { workspaceExportSameOrigin } from "@/lib/security/workspace-export-origin";
import { createClient } from "@/lib/supabase/server";

export const maxDuration = 300;
const PAGE = 1000;

/** Everything an administrator needs to keep or move the workspace's records, in one Excel file. */
export async function POST(request: Request) {
  const requestId = requestIdOf(request);
  const refuse = (status: number, code: string, message: string) => jsonError(status, code, message, requestId);
  if (
    !workspaceExportSameOrigin(request, publicEnv.NEXT_PUBLIC_APP_URL) ||
    request.headers.get("content-type")?.split(";")[0] !== "application/json"
  )
    return refuse(403, "forbidden", "Use the workspace to confirm this export.");
  const resolution = await resolveWorkspace();
  if (!resolution.ok) return refuse(resolution.status, "unauthorized", "Sign in to export data.");
  const { ctx } = resolution;
  if (!ctx.role.is_superuser)
    return refuse(403, "forbidden", "Only an organization administrator can export the full workspace.");
  if ((await getAccessSummary())?.aal !== "aal2")
    return refuse(403, "two_factor_required", "Sign in with two-factor authentication first.");
  if (!(await rateLimit(`full-export:${ctx.userId}`, 3, 3600)))
    return refuse(429, "rate_limited", "Export limit reached. Try again later.");
  const body = (await request.json().catch(() => null)) as { locale?: unknown } | null;
  const locale = body?.locale === "ar" ? "ar" : "en";
  const org = ctx.organization.id;
  const db = await createClient();
  const failed = (code?: string) => {
    logger.error("full workspace export failed", { requestId, code });
    return refuse(500, "export_failed", "Export failed. No partial file was returned.");
  };

  const counts = await Promise.all(
    FULL_EXPORT_SHEETS.map((sheet) => {
      const query = db.from(sheet.key).select("id", { count: "exact", head: true }).eq("organization_id", org);
      return "live" in sheet ? query : query.is("deleted_at", null);
    }),
  );
  const broken = counts.find((result) => result.error || result.count === null);
  if (broken) return failed(broken.error?.code);
  const total = counts.reduce((sum, result) => sum + result.count!, 0);
  if (total > MAX_FULL_EXPORT_ROWS)
    return refuse(413, "export_too_large", "The workspace is too large for one file. Export each list separately.");

  const [members, statuses, sources, pipelines, t] = await Promise.all([
    memberNameMap(org),
    getLeadStatuses(org),
    getLeadSources(org),
    getAllPipelines(org),
    getTranslations({ locale, namespace: "fullExport" }),
  ]);
  const named = (rows: { id: string; name: string }[]) => new Map(rows.map((row) => [row.id, row.name]));
  const names = {
    owner_id: members,
    status_id: named(statuses),
    source_id: named(sources),
    pipeline_id: named(pipelines),
    stage_id: named(pipelines.flatMap((pipeline) => pipeline.stages)),
  };

  const sheets: { name: string; header: string[]; rows: Record<string, unknown>[] }[] = [];
  const written: Record<string, number> = {};
  for (const [index, sheet] of FULL_EXPORT_SHEETS.entries()) {
    const records: Record<string, unknown>[] = [];
    for (let after = ""; ;) {
      // The column list is checked in the database tests; as plain text it keeps the types simple.
      let query = db
        .from(sheet.key as string)
        .select(sheet.columns as string)
        .eq("organization_id", org)
        .order("id")
        .limit(PAGE);
      if (!("live" in sheet)) query = query.is("deleted_at", null);
      if (after) query = query.gt("id", after);
      const { data, error } = await query;
      if (error || !data) return failed(error?.code);
      const page = data as unknown as Record<string, unknown>[];
      if (!page.length) break;
      records.push(...page);
      if (records.length > MAX_FULL_EXPORT_ROWS) break;
      after = String(page.at(-1)!.id);
    }
    // Never hand over a file that silently misses rows.
    if (records.length !== counts[index]!.count)
      return refuse(409, "export_incomplete", "Records changed during the export. Try again.");
    written[sheet.key] = records.length;
    sheets.push({ name: sheet.key, ...fullExportTable(sheet.columns, records, names) });
  }
  sheets.unshift({
    name: "about",
    header: ["item", "detail"],
    rows: [
      { item: t("workspace"), detail: ctx.organization.name },
      { item: t("preparedAt"), detail: new Date().toISOString() },
      ...FULL_EXPORT_SHEETS.map(({ key }) => ({ item: key, detail: written[key] })),
      { item: t("notIncluded"), detail: t("notIncludedList") },
    ],
  });

  let file: Uint8Array<ArrayBuffer>;
  try {
    file = await multiSheetWorkbook(sheets);
  } catch {
    return failed("file");
  }
  const audit = await db.rpc("workspace_log_full_export", { p_org: org, p_counts: written });
  if (audit.error) {
    logger.error("full workspace export audit failed", { requestId, code: audit.error.code });
    return refuse(500, "export_audit_failed", "Export could not be recorded. No file was returned.");
  }
  logger.info("full export", { requestId, rows: total, org, user: ctx.userId });
  return new NextResponse(file, {
    headers: {
      "cache-control": "private, no-store",
      "content-type": EXPORT_TYPES.xlsx,
      "content-disposition": `attachment; filename="workspace-${new Date().toISOString().slice(0, 10)}.xlsx"`,
      "x-request-id": requestId,
    },
  });
}
