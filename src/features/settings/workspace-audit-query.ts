import "server-only";
import { memberNameMap } from "@/features/crm/lookups";
import type { WorkspaceContext } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { auditAreas, auditEvents, auditReferences } from "./workspace-audit-changes";
import type { workspaceAuditQuery } from "./workspace-audit-model";

/** The one filtered query used by the list and its download; row security still decides what is returned. */
export async function loadWorkspaceAudit(
  ctx: WorkspaceContext,
  query: ReturnType<typeof workspaceAuditQuery>,
  range: { from: number; to: number },
) {
  const db = await createClient();
  let request = db
    .from("audit_logs")
    .select("id, action, entity_type, entity_id, summary, actor_id, actor_type, created_at, changes", {
      count: "exact",
    })
    .eq("organization_id", ctx.organization.id)
    .eq("scope", "organization");
  if (query.actorType) request = request.eq("actor_type", query.actorType);
  if (query.actorId) request = request.eq("actor_id", query.actorId);
  if (query.area) request = request.in("entity_type", [...auditAreas[query.area]]);
  if (query.event)
    request = request.or(auditEvents[query.event].map((pattern) => `action.like."${pattern}"`).join(","));
  if (query.from) request = request.gte("created_at", query.from);
  if (query.through) request = request.lte("created_at", query.through);
  return request
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .range(range.from, range.to);
}

/** Names for IDs in the change details, limited to what the reader may already see. */
export async function auditNames(ctx: WorkspaceContext, rows: readonly { changes: unknown }[]) {
  const names = new Map(await memberNameMap(ctx.organization.id));
  const db = await createClient();
  const tables = [...auditReferences(rows)];
  const results = await Promise.all(
    tables.map(([table, ids]) =>
      db
        .from(table)
        .select("id, name")
        .eq("organization_id", ctx.organization.id)
        .in("id", [...ids].slice(0, 200)),
    ),
  );
  for (const result of results)
    for (const row of (result.data ?? []) as { id: string; name: string }[]) names.set(row.id, row.name);
  return names;
}
