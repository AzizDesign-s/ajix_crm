import { NextResponse } from "next/server";
import { getAccessSummary } from "@/lib/auth/session";
import {
  analyticsCurrencyResult,
  analyticsMoneyHeader,
  DEFAULT_ANALYTICS_CURRENCY,
  requestedAnalyticsCurrency,
  scopeAnalyticsMonthly,
} from "@/features/platform/analytics-currency";
import { reportMonths } from "@/features/platform/reporting";
import { toCsv } from "@/lib/csv";
import { jsonError, requestIdOf } from "@/lib/http";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const requestId = requestIdOf(request);
  const summary = await getAccessSummary();
  const perms = summary?.platform?.status === "active" ? summary.platform.permissions : [];
  if (
    (summary?.platform?.mfa_required && summary.aal !== "aal2") ||
    (!perms.includes("platform.all") && !perms.includes("analytics.read"))
  )
    return jsonError(403, "forbidden", "Forbidden", requestId);
  const { searchParams } = new URL(request.url);
  const months = reportMonths(searchParams.get("months"));
  const requestedCurrency = requestedAnalyticsCurrency(searchParams.get("currency"));
  const supabase = await createClient();
  const [analytics, moneyResult] = await Promise.all([
    supabase.rpc("platform_analytics", { p_months: months }),
    supabase.rpc("platform_analytics_currency", { p_months: months, p_currency: requestedCurrency }),
  ]);
  const scope = analyticsCurrencyResult.safeParse(moneyResult.data);
  const legacy = analytics.data as { monthly: ({ month: string } & Record<string, unknown>)[] } | null;
  const rows = legacy && scope.success ? scopeAnalyticsMonthly(legacy.monthly, scope.data.monthly) : null;
  if (analytics.error || moneyResult.error || !scope.success || !rows)
    return jsonError(500, "failed", "Could not build the report", requestId);
  const currency = scope.data.currency;
  const suffix = currency === DEFAULT_ANALYTICS_CURRENCY ? "" : "-" + currency.toLowerCase();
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
    ].map((key) => ({ key, label: analyticsMoneyHeader(key, currency) })),
    rows,
  );
  return new NextResponse(csv, {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": 'attachment; filename="ajix-platform-analytics-' + months + "m" + suffix + '.csv"',
      "cache-control": "private, no-store",
    },
  });
}
