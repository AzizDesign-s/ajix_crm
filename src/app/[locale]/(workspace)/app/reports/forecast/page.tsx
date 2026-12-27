import { MonthlyTargetForecast } from "@/features/reports/monthly-target-forecast";
import { TrendingUp } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { OptimusCreateFrame } from "@/components/platform/optimus-create-form";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { buttonClass } from "@/components/ui/button";
import { EmptyState, ErrorState } from "@/components/ui/feedback";
import { myDayBounds } from "@/features/activities/my-day";
import {
  canSeeWorkspaceForecast,
  forecastHorizons,
  workspaceForecastHorizon,
  workspaceForecastRows,
} from "@/features/reports/currency-forecast-model";
import { Link } from "@/i18n/navigation";
import { requirePermission } from "@/lib/auth/workspace";
import type { SearchParams } from "@/lib/list-params";
import { createClient } from "@/lib/supabase/server";
import { formatCurrency, formatNumber } from "@/lib/utils";

export default async function CurrencyForecast({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<SearchParams>;
}) {
  const ctx = await requirePermission("reports.read");
  const { locale } = await params,
    sp = await searchParams;
  const t = await getTranslations("workspaceForecast");
  const days = workspaceForecastHorizon(sp.days);
  const allowed = canSeeWorkspaceForecast(ctx);
  const { day } = myDayBounds(ctx.organization.timezone);
  const response = allowed
    ? await (
        await createClient()
      ).rpc("workspace_currency_forecast", { p_org: ctx.organization.id, p_start: day, p_days: days })
    : null;
  const parsed = workspaceForecastRows.safeParse(response?.error ? null : response?.data);
  const groups = parsed.success ? [...new Set(parsed.data.map((row) => row.currency))] : [];
  return (
    <OptimusCreateFrame
      title={t("title")}
      description={t("description")}
      icon={<TrendingUp />}
      actions={
        <Link href="/app/reports" className={buttonClass("outline", "sm")}>
          {t("back")}
        </Link>
      }
    >
      <MonthlyTargetForecast ctx={ctx} locale={locale} />
      {allowed ? (
        <div className="flex flex-wrap gap-2" aria-label={t("horizon")}>
          {forecastHorizons.map((n) => (
            <Link
              key={n}
              href={"/app/reports/forecast?days=" + n}
              aria-current={days === n ? "page" : undefined}
              className={buttonClass(days === n ? "primary" : "outline", "sm")}
            >
              {t("days", { count: n })}
            </Link>
          ))}
        </div>
      ) : null}
      {!allowed ? (
        <ErrorState title={t("restricted")} />
      ) : !parsed.success ? (
        <ErrorState title={t("unavailable")} />
      ) : !groups.length ? (
        <EmptyState title={t("empty")} />
      ) : (
        groups.map((currency) => (
          <Card key={currency}>
            <CardHeader title={currency} />
            <CardBody>
              <div className="overflow-x-auto">
                <table className="w-full text-start text-sm">
                  <thead>
                    <tr>
                      {["bucket", "deals", "pipeline", "weighted"].map((label) => (
                        <th scope="col" className="p-2 text-start" key={label}>
                          {t(label as "bucket")}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {parsed.data
                      .filter((row) => row.currency === currency)
                      .map((row) => (
                        <tr className="border-t border-border" key={row.bucket}>
                          <th scope="row" className="p-2 text-start font-medium">
                            {t(row.bucket)}
                          </th>
                          <td className="p-2">{formatNumber(row.count, locale)}</td>
                          <td className="p-2">{formatCurrency(row.pipeline_value, currency, locale)}</td>
                          <td className="p-2">{formatCurrency(row.weighted_value, currency, locale)}</td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
            </CardBody>
          </Card>
        ))
      )}
    </OptimusCreateFrame>
  );
}
