import { NextResponse } from "next/server";
import { getAccessSummary } from "@/lib/auth/session";
import { toCsv } from "@/lib/csv";
import { jsonError, requestIdOf } from "@/lib/http";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const requestId = requestIdOf(request);
  const summary = await getAccessSummary();
  const perms = summary?.platform?.status === "active" ? summary.platform.permissions : [];
  if (!perms.includes("platform.all") && !perms.includes("analytics.read"))
    return jsonError(403, "forbidden", "Forbidden", requestId);
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("platform_analytics", { p_months: 24 });
  if (error || !data) return jsonError(500, "failed", "Could not build the report", requestId);
  const rows = (data as { monthly: Record<string, unknown>[] }).monthly;
  const csv = toCsv(
    [
      "month",
      "new_organizations",
      "users_joined",
      "invoiced",
      "collected",
      "renewals",
      "churn_events",
      "periods_ended",
    ].map((key) => ({ key, label: key })),
    rows,
  );
  return new NextResponse(csv, {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": 'attachment; filename="ajix-platform-analytics.csv"',
      "cache-control": "private, no-store",
    },
  });
}
