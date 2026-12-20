import { NextResponse } from "next/server";
import { analyticsDateRange, analyticsDateRangeResult } from "@/features/platform/analytics-date-range";
import { getAccessSummary } from "@/lib/auth/session";
import { toCsv } from "@/lib/csv";
import { jsonError, requestIdOf } from "@/lib/http";
import { createClient } from "@/lib/supabase/server";

export async function GET(request: Request) {
  const id = requestIdOf(request);
  const access = await getAccessSummary();
  const staff = access?.platform;
  if (
    !staff ||
    staff.status !== "active" ||
    (staff.mfa_required && access?.aal !== "aal2") ||
    !staff.permissions.some((p) => p === "platform.all" || p === "analytics.read")
  )
    return jsonError(403, "forbidden", "Forbidden", id);
  const input = analyticsDateRange(new URL(request.url).searchParams);
  if (input.state !== "valid") return jsonError(400, "invalid_range", "Invalid reporting range", id);
  const { data, error } = await (await createClient()).rpc("platform_analytics_date_range", input.rpc);
  if (error?.code === "22023") return jsonError(400, "invalid_range", "Invalid reporting range or currency", id);
  const parsed = analyticsDateRangeResult.safeParse(error ? null : data);
  if (!parsed.success || parsed.data.currency !== input.rpc.p_currency)
    return jsonError(500, "failed", "Could not build the report", id);
  const { currency, current, prior } = parsed.data;
  const columns = ["period", "from", "through", "currency", ...input.metrics].map((key) => ({ key, label: key }));
  return new NextResponse(
    toCsv(columns, [
      { period: "current", currency, ...current },
      { period: "prior", currency, ...prior },
    ]),
    {
      headers: {
        "content-type": "text/csv; charset=utf-8",
        "content-disposition": 'attachment; filename="ajix-analytics-date-range.csv"',
        "cache-control": "private, no-store",
      },
    },
  );
}
