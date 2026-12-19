import { NextResponse } from "next/server";
import { auditQuery, auditResultSchema } from "@/features/platform/audit-view-model";
import { getAccessSummary } from "@/lib/auth/session";
import { toCsv } from "@/lib/csv";
import { jsonError, requestIdOf } from "@/lib/http";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
const columns = [
  "id",
  "created_at",
  "scope",
  "action",
  "entity_type",
  "actor_type",
  "organization_name",
  "field_count",
];

export async function GET(request: Request) {
  const requestId = requestIdOf(request);
  const summary = await getAccessSummary();
  const platform = summary?.platform;
  const has = (p: string) => platform?.permissions.includes("platform.all") || platform?.permissions.includes(p);
  if (
    !platform ||
    platform.status !== "active" ||
    (platform.mfa_required && summary?.aal !== "aal2") ||
    !has("audit.read") ||
    !has("settings.manage")
  )
    return jsonError(403, "forbidden", "Forbidden", requestId);
  const params = new URL(request.url).searchParams;
  if (params.getAll("organization_id").length > 1)
    return jsonError(400, "invalid_filter", "Invalid organization", requestId);
  const query = auditQuery(Object.fromEntries(params));
  if (query.invalidDate || query.invalidOrganization)
    return jsonError(400, "invalid_filter", "Invalid audit filters", requestId);
  if (query.rpcParameters.organization_id && !has("organizations.read"))
    return jsonError(403, "forbidden", "Forbidden", requestId);
  const db = await createClient();
  const { data, error } = await db.rpc("platform_audit_read", { p: { ...query.rpcParameters, limit: 100, offset: 0 } });
  const result = error ? null : auditResultSchema.safeParse(data);
  if (!result?.success) return jsonError(500, "failed", "Could not build the audit export", requestId);
  return new NextResponse(
    toCsv(
      columns.map((key) => ({ key, label: key })),
      result.data.rows,
    ),
    {
      headers: {
        "content-type": "text/csv; charset=utf-8",
        "content-disposition": 'attachment; filename="ajix-audit-latest-100.csv"',
        "cache-control": "private, no-store",
      },
    },
  );
}
