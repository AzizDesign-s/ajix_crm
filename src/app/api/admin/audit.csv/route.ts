import { NextResponse } from "next/server";
import { auditCsvColumns, auditCsvRows, auditQuery, auditResultSchema } from "@/features/platform/audit-view-model";
import { decidePlatformAccess } from "@/lib/auth/platform-decision";
import { canPlatform } from "@/lib/permissions";
import { getAccessSummary } from "@/lib/auth/session";
import { toCsv } from "@/lib/csv";
import { jsonError, requestIdOf } from "@/lib/http";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
export async function GET(request: Request) {
  const requestId = requestIdOf(request);
  const decision = decidePlatformAccess(await getAccessSummary());
  if (
    decision.kind !== "allowed" ||
    !canPlatform(decision.access, "audit.read") ||
    !canPlatform(decision.access, "settings.manage")
  )
    return jsonError(403, "forbidden", "Forbidden", requestId);
  const params = new URL(request.url).searchParams;
  const query = auditQuery(params);
  if (query.invalidDate || query.invalidOrganization || query.invalidFilters)
    return jsonError(400, "invalid_filter", "Invalid audit filters", requestId);
  if (query.rpcParameters.organization_id && !canPlatform(decision.access, "organizations.read"))
    return jsonError(403, "forbidden", "Forbidden", requestId);
  const db = await createClient();
  const { data, error } = await db.rpc("platform_audit_read", { p: { ...query.rpcParameters, limit: 100, offset: 0 } });
  const result = error ? null : auditResultSchema.safeParse(data);
  if (!result?.success) return jsonError(500, "failed", "Could not build the audit export", requestId);
  return new NextResponse(
    toCsv(
      auditCsvColumns.map((key) => ({ key, label: key })),
      auditCsvRows(result.data.rows),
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
