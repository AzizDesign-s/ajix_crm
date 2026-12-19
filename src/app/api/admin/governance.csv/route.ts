import { NextResponse } from "next/server";
import {
  canExportGovernance,
  GOVERNANCE_EXPORT_FIELDS,
  GOVERNANCE_EXPORT_LIMIT,
  governanceCsv,
} from "@/features/platform/governance-export";
import { getAccessSummary } from "@/lib/auth/session";
import { jsonError, requestIdOf } from "@/lib/http";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const requestId = requestIdOf(request);
  if (!canExportGovernance(await getAccessSummary())) {
    return jsonError(403, "forbidden", "Active platform access and MFA verification are required.", requestId);
  }
  const db = await createClient();
  const { data, count, error } = await db
    .from("organizations")
    .select(GOVERNANCE_EXPORT_FIELDS, { count: "exact" })
    .order("id")
    .limit(GOVERNANCE_EXPORT_LIMIT);
  if (error || !data || count === null) {
    return jsonError(503, "export_unavailable", "The workspace summary could not be loaded.", requestId);
  }
  if (count !== data.length) {
    return jsonError(
      409,
      "export_limit",
      "The workspace catalog exceeds the export limit. No partial file was returned.",
      requestId,
    );
  }
  return new NextResponse(governanceCsv(data), {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": 'attachment; filename="ajix-workspace-summary.csv"',
      "cache-control": "private, no-store",
      "x-content-type-options": "nosniff",
    },
  });
}
