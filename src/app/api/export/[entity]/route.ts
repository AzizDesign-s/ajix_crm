import { workspaceExportSameOrigin } from "@/lib/security/workspace-export-origin";
import { publicEnv } from "@/config/env";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getTranslations } from "next-intl/server";
import { getAllPipelines, getLeadSources, getLeadStatuses, localizedName, memberNameMap } from "@/features/crm/lookups";
import { needsSafeDirectory } from "@/features/crm/workspace-safe-directory-model";
import { resolveWorkspace } from "@/lib/auth/workspace";
import { toCsv } from "@/lib/csv";
import { jsonError, requestIdOf } from "@/lib/http";
import {
  matchingCountUnchanged,
  parseMatchingExport,
  parseSelectedExport,
  selectedExportMaxBytes,
  selectedRowsMatch,
} from "@/lib/selected-workspace-export";
import { parseVisibleLeadExport, visibleLeadExportPlan, visibleLeadExportRow } from "@/lib/visible-lead-export";
import { EXPORT_TYPES, MAX_PDF_EXPORT_ROWS } from "@/lib/export-format";
import {
  parseVisibleRecordExport,
  visibleRecordExportPlan,
  visibleRecordExportRow,
  type VisibleTable,
} from "@/lib/visible-record-export";
import { logger } from "@/lib/logger";
import { can } from "@/lib/permissions";
import { workspaceMatchQuery } from "@/lib/workspace-match-query";
import { rateLimit } from "@/lib/security/rate-limit";
import { createClient } from "@/lib/supabase/server";
import {
  appendWorkspaceExportPage,
  MAX_WORKSPACE_EXPORT_ROWS,
  planWorkspaceExport,
  WORKSPACE_EXPORT_PAGE_SIZE,
  type ExportPageRow,
} from "@/lib/workspace-export";

type RouteProps = { params: Promise<{ entity: string }> };
export async function GET(request: Request, props: RouteProps) {
  return exportCsv(request, props);
}
export async function POST(request: Request, props: RouteProps) {
  if (
    !workspaceExportSameOrigin(request, publicEnv.NEXT_PUBLIC_APP_URL) ||
    request.headers.get("content-type")?.split(";")[0] !== "application/json"
  ) {
    return jsonError(403, "forbidden", "Use the workspace to confirm this export.", requestIdOf(request));
  }
  return exportCsv(request, props);
}

async function exportRequestBody(request: Request): Promise<unknown> {
  const reader = request.body?.getReader();
  if (!reader) return null;
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let size = 0;
  let text = "";
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > selectedExportMaxBytes) {
        await reader.cancel();
        return null;
      }
      text += decoder.decode(value, { stream: true });
    }
    return JSON.parse(text + decoder.decode());
  } catch {
    return null;
  } finally {
    reader.releaseLock();
  }
}

async function exportCsv(request: Request, { params }: RouteProps) {
  const requestId = requestIdOf(request);
  const { entity } = await params;
  const parsed = z.enum(["leads", "contacts", "companies", "deals", "products"]).safeParse(entity);
  if (!parsed.success) return jsonError(404, "not_found", "Unknown export", requestId);
  const table = parsed.data;

  const resolution = await resolveWorkspace();
  if (!resolution.ok) return jsonError(resolution.status, "unauthorized", "Sign in to export data.", requestId);
  const ctx = resolution.ctx;
  const confirmedRequest = request.method === "POST";
  if (confirmedRequest && (!can(ctx, `${table}.read`) || !can(ctx, `${table}.export`) || needsSafeDirectory(ctx))) {
    return jsonError(403, "forbidden", "You do not have permission to export these records.", requestId);
  }
  const payload = confirmedRequest ? await exportRequestBody(request) : null;
  const selection = parseSelectedExport(payload);
  const matching = parseMatchingExport(payload);
  const visibleLead = table === "leads" ? parseVisibleLeadExport(payload) : null;
  const visibleRecord = table === "leads" ? null : parseVisibleRecordExport(table, payload);
  const confirmedMatches = matching ?? visibleLead ?? visibleRecord;
  const visibleBody = visibleLead ?? visibleRecord;
  const format = confirmedMatches?.format ?? "csv";
  if (confirmedRequest && !selection && !confirmedMatches)
    return jsonError(400, "invalid_confirmation", "The export confirmation is invalid.", requestId);
  const filterParams = selection?.filters ?? confirmedMatches?.filters ?? new URL(request.url).searchParams;
  const fieldEntity = { leads: "lead", contacts: "contact", companies: "company", deals: "deal", products: "product" }[
    table
  ];
  const hidden = new Set(
    ctx.role.is_superuser
      ? []
      : ctx.fieldPermissions
          .filter((item) => item.entity === fieldEntity && item.access === "hidden")
          .map((item) => item.field),
  );
  const plan = planWorkspaceExport(table, filterParams, hidden, ctx.userId);
  const visible = visibleLead
    ? visibleLeadExportPlan(visibleLead.visibleColumns, hidden, visibleLead.locale)
    : visibleRecord
      ? visibleRecordExportPlan(table as VisibleTable, visibleRecord.visibleColumns, hidden, visibleRecord.locale)
      : null;
  if (format === "pdf" && !visibleBody)
    return jsonError(400, "invalid_confirmation", "Choose the visible columns for a printable file.", requestId);
  if (visibleBody && !visible)
    return jsonError(403, "forbidden_columns", "These visible columns are not available for export.", requestId);
  if (!can(ctx, `${table}.read`) || !can(ctx, `${table}.export`) || plan.error === "forbidden")
    return jsonError(403, "forbidden", "You do not have permission to export this data with these filters.", requestId);
  if (plan.error === "invalid") return jsonError(400, "invalid_filters", "The export filters are invalid.", requestId);
  if (!(await rateLimit(`export:${ctx.userId}`, 20, 3600)))
    return jsonError(429, "rate_limited", "Export limit reached. Try again later.", requestId);

  const projection = [...new Set(["id", ...(visible?.projection ?? plan.columns)])].join(",");
  const match = await workspaceMatchQuery({
    ctx,
    table,
    filterParams,
    plan,
    hidden,
    projection,
    ids: selection?.ids,
  });
  if (!match.ok) return jsonError(match.status, match.code, match.message, requestId);
  const { fetchPage, dealAge, advanced, advancedDeal } = match;
  const supabase = await createClient();

  const failed = (code?: string) => {
    logger.error("workspace export query failed", { requestId, code });
    return jsonError(500, "export_failed", "Export failed. No partial file was returned.", requestId);
  };
  const changed = () =>
    jsonError(
      409,
      "export_incomplete",
      "The export could not be read completely. Try again or use narrower filters.",
      requestId,
    );
  const first = await fetchPage(0, WORKSPACE_EXPORT_PAGE_SIZE, true);
  if (first.error || first.count === null) return failed(first.error?.code);
  const mismatch = () =>
    jsonError(
      409,
      "selection_changed",
      "Some selected records may no longer match. Refresh and select rows again.",
      requestId,
    );
  if (selection && first.count !== selection.ids.length) return mismatch();
  if (first.count > MAX_WORKSPACE_EXPORT_ROWS)
    return jsonError(
      413,
      "export_too_large",
      "More than 20,000 rows match. Narrow the filters before exporting.",
      requestId,
    );

  if (format === "pdf" && first.count > MAX_PDF_EXPORT_ROWS)
    return jsonError(413, "export_too_large", "A printable file is limited to 1,000 rows.", requestId);

  if (confirmedMatches && !matchingCountUnchanged(confirmedMatches.expectedCount, first.count))
    return jsonError(
      409,
      "count_changed",
      "The matching count changed. Refresh and confirm the export again.",
      requestId,
    );

  const records: ExportPageRow[] = [];
  const seen = new Set<string>();
  if (!appendWorkspaceExportPage(records, seen, (first.data ?? []) as unknown as ExportPageRow[], first.count))
    return changed();
  // Abort explicitly if an unusually small server cap would require too many requests.
  let pagesRead = 1;
  while (records.length < first.count) {
    if (++pagesRead > 100) return changed();
    const { data, error } = await fetchPage(
      records.length,
      Math.min(WORKSPACE_EXPORT_PAGE_SIZE, first.count - records.length),
    );
    if (error) return failed(error.code);
    if (!appendWorkspaceExportPage(records, seen, (data ?? []) as unknown as ExportPageRow[], first.count))
      return changed();
  }
  if (first.count > 0) {
    const probe = await fetchPage(0, 1, true, true);
    if (probe.error) return failed(probe.error.code);
    if (probe.count !== first.count) return changed();
  }

  if (selection && !selectedRowsMatch(new Set(selection.ids), records)) return mismatch();

  const visibility: readonly string[] | undefined = visibleBody?.visibleColumns;
  const stages =
    visibleRecord && table === "deals" && visibility?.some((key) => key === "stage_name" || key === "weighted")
      ? (await getAllPipelines(ctx.organization.id)).flatMap((pipeline) => pipeline.stages)
      : [];
  const [names, statusNames, sourceNames] = await Promise.all([
    (visibility ? visibility.includes("owner_name") : plan.headers.includes("owner"))
      ? memberNameMap(ctx.organization.id)
      : new Map<string, string>(),
    visibility?.includes("status_name") ? getLeadStatuses(ctx.organization.id) : [],
    visibility?.includes("source_name") ? getLeadSources(ctx.organization.id) : [],
  ]);
  const lookup = {
    owners: names,
    statuses: new Map(statusNames.map((row) => [row.id, localizedName(row, visibleLead?.locale ?? "en")])),
    sources: new Map(sourceNames.map((row) => [row.id, localizedName(row, visibleLead?.locale ?? "en")])),
  };
  const recordLabels = {
    owners: names,
    stages: new Map(
      stages.map((stage) => [
        stage.id,
        { name: localizedName(stage, visibleRecord?.locale ?? "en"), probability: stage.probability },
      ]),
    ),
    currency: ctx.organization.currency,
    timezone: ctx.organization.timezone,
  };
  const rows = records.map((record) =>
    visibleLead
      ? visibleLeadExportRow(record, visibleLead.visibleColumns, visibleLead.locale, lookup)
      : visibleRecord
        ? visibleRecordExportRow(
            table as VisibleTable,
            record,
            visibleRecord.visibleColumns,
            visibleRecord.locale,
            recordLabels,
          )
        : Object.fromEntries(
            plan.headers.map((key) => [
              key,
              key === "owner" ? (names.get(String(record.owner_id)) ?? "") : record[key],
            ]),
          ),
  );
  const columns = visible?.header ?? plan.headers.map((key) => ({ key, label: key }));
  let file: string | Uint8Array<ArrayBuffer>;
  try {
    if (format === "csv") file = toCsv(columns, rows);
    else {
      const { recordPdf, recordWorkbook } = await import("@/lib/record-file");
      const locale = visibleBody?.locale ?? "en";
      const nav = await getTranslations({ locale, namespace: "nav" });
      const input = { title: nav(table), organization: ctx.organization.name, locale, columns, rows };
      file =
        format === "xlsx"
          ? await recordWorkbook(input)
          : await recordPdf({ ...input, timezone: ctx.organization.timezone });
    }
  } catch {
    return failed("file");
  }
  const audit = await supabase.rpc("log_data_export", {
    p_org: ctx.organization.id,
    p_entity: table,
    p_rows: rows.length,
    p_filters: {
      ...Object.fromEntries(plan.filters.map(([param, , value]) => [param, confirmedRequest ? true : value])),
      ...(plan.view ? { view: plan.view } : {}),
      searchApplied: Boolean(plan.q),
      ...(format === "csv" ? {} : { format }),
      ...(filterParams.has("rules") ? { conditionsApplied: true } : {}),
      ...(filterParams.has("unit") ? { unitApplied: true } : {}),
      ...(dealAge?.ok && dealAge.cutoff ? { dealAgeApplied: true } : {}),
      ...(selection ? { selection: "explicit_ids", selectedCount: selection.ids.length } : {}),
      ...(matching ? { selection: "confirmed_matches", confirmedCount: matching.expectedCount } : {}),
      ...(visibleBody
        ? {
            selection: "visible_columns",
            confirmedCount: visibleBody.expectedCount,
            columns: visibleBody.visibleColumns,
          }
        : {}),
      ...(advanced.status || advanced.priority
        ? {
            advanced: {
              mode: advanced.mode,
              hasStatus: Boolean(advanced.status),
              hasPriority: Boolean(advanced.priority),
            },
          }
        : {}),
      ...(advancedDeal.status || advancedDeal.stage || advancedDeal.from
        ? {
            advanced: {
              mode: advancedDeal.mode,
              hasStatus: Boolean(advancedDeal.status),
              hasStage: Boolean(advancedDeal.stage),
              hasCloseRange: Boolean(advancedDeal.from),
            },
          }
        : {}),
      sort: plan.sort,
      dir: plan.direction,
    },
  });
  if (audit.error) {
    logger.error("workspace export audit failed", { requestId, code: audit.error.code });
    return jsonError(500, "export_audit_failed", "Export could not be recorded. No file was returned.", requestId);
  }
  logger.info("export", { requestId, entity: table, rows: rows.length, org: ctx.organization.id, user: ctx.userId });
  return new NextResponse(file, {
    headers: {
      "cache-control": "private, no-store",
      "content-type": EXPORT_TYPES[format],
      "content-disposition": `attachment; filename="${table}-${new Date().toISOString().slice(0, 10)}.${format}"`,
      "x-request-id": requestId,
    },
  });
}
