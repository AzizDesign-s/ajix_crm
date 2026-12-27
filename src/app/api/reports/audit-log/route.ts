import { NextResponse } from "next/server";
import { auditChanges } from "@/features/settings/workspace-audit-changes";
import { AUDIT_EXPORT_LIMIT, workspaceAuditQuery } from "@/features/settings/workspace-audit-model";
import { auditNames, loadWorkspaceAudit } from "@/features/settings/workspace-audit-query";
import { resolveWorkspace } from "@/lib/auth/workspace";
import { toCsv } from "@/lib/csv";
import { jsonError, requestIdOf } from "@/lib/http";
import { can } from "@/lib/permissions";
import { rateLimit } from "@/lib/security/rate-limit";
import { createClient } from "@/lib/supabase/server";

const BATCH = 1000;

export async function GET(request: Request) {
  const requestId = requestIdOf(request);
  const resolution = await resolveWorkspace();
  if (!resolution.ok) return jsonError(resolution.status, "unauthorized", "Sign in required", requestId);
  const ctx = resolution.ctx;
  if (!can(ctx, "audit.read") || !can(ctx, "reports.export"))
    return jsonError(403, "forbidden", "You do not have permission to export the audit log.", requestId);
  if (!(await rateLimit(`audit-export:${ctx.userId}`, 10, 900)))
    return jsonError(429, "rate_limited", "Too many downloads. Please wait and try again.", requestId);
  const params: Record<string, string | string[]> = {};
  const search = new URL(request.url).searchParams;
  for (const key of new Set(search.keys())) {
    const values = search.getAll(key);
    params[key] = values.length === 1 ? values[0]! : values;
  }
  const query = workspaceAuditQuery({ ...params, page: undefined, size: undefined });
  if (query.invalid) return jsonError(400, "invalid_filters", "Check the audit filters.", requestId);

  const failed = () => jsonError(503, "export_failed", "The audit log could not be exported.", requestId);
  type Row = NonNullable<Awaited<ReturnType<typeof loadWorkspaceAudit>>["data"]>[number];
  const rows: Row[] = [];
  let total = 0;
  // A fixed end keeps pages stable while new events arrive.
  const snapshot = { ...query, through: query.through ?? new Date().toISOString() };
  do {
    const page = await loadWorkspaceAudit(ctx, snapshot, { from: rows.length, to: rows.length + BATCH - 1 });
    if (page.error || !page.data || page.count === null) return failed();
    total = page.count;
    if (total > AUDIT_EXPORT_LIMIT)
      return jsonError(413, "too_many", `Narrow the filters to ${AUDIT_EXPORT_LIMIT} events or fewer.`, requestId);
    if (!page.data.length) break;
    rows.push(...page.data);
  } while (rows.length < total);
  if (rows.length !== total) return failed();

  const names = await auditNames(ctx, rows);
  const audit = await (
    await createClient()
  ).rpc("workspace_log_audit_export", {
    p_org: ctx.organization.id,
    p_rows: rows.length,
    p_filters: {
      actor_type: query.actorType,
      actor_id: query.actorId,
      area: query.area,
      event: query.event,
      from: query.from,
      through: query.through,
    },
  });
  if (audit.error) return failed();
  return new NextResponse(
    toCsv(
      ["time_utc", "actor", "actor_type", "action", "area", "record_id", "changes"].map((key) => ({
        key,
        label: key,
      })),
      rows.map((row) => ({
        time_utc: new Date(row.created_at).toISOString(),
        actor: row.actor_id ? (names.get(row.actor_id) ?? "") : "",
        actor_type: row.actor_type,
        action: row.action,
        area: row.entity_type,
        record_id: row.entity_id,
        changes: auditChanges(ctx, row, names)
          .map((c) => (c.hidden ? `${c.field}: changed` : `${c.field}: ${c.from ?? "empty"} -> ${c.to ?? "empty"}`))
          .join("; "),
      })),
    ),
    {
      headers: {
        "content-type": "text/csv; charset=utf-8",
        "content-disposition": "attachment; filename=audit-log.csv",
        "cache-control": "private, no-store",
        "x-request-id": requestId,
      },
    },
  );
}
