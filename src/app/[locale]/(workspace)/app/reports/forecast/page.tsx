import { MonthlyTargetForecast } from "@/features/reports/monthly-target-forecast";
import { getTranslations } from "next-intl/server";
import { OptimusCreateFrame } from "@/components/platform/optimus-create-form";
import { Banknote, Handshake, Scale } from "lucide-react";
import { BarChartView } from "@/components/charts";
import { Card, CardBody, CardHeader, StatCard } from "@/components/ui/card";
import { SegmentedGroup, SegmentLink } from "@/components/ui/segmented";
import { EmptyState, ErrorState } from "@/components/ui/feedback";
import { myDayBounds } from "@/features/activities/my-day";
import {
  canSeeWorkspaceForecast,
  forecastHorizons,
  workspaceForecastHorizon,
  workspaceForecastRows,
} from "@/features/reports/currency-forecast-model";
import { requirePermission } from "@/lib/auth/workspace";
import type { SearchParams } from "@/lib/list-params";
import { createClient } from "@/lib/supabase/server";
import { formatCurrency, formatNumber } from "@/lib/utils";

export async function generateMetadata() {
  const t = await getTranslations("workspaceForecast");
  return { title: t("title") };
}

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
    <OptimusCreateFrame title={t("title")} description={t("description")}>
      <MonthlyTargetForecast ctx={ctx} locale={locale} />
      {allowed ? (
        <SegmentedGroup label={t("horizon")} className="self-start justify-self-start">
          {forecastHorizons.map((n) => (
            <SegmentLink key={n} href={"/app/reports/forecast?days=" + n} active={days === n}>
              {t("days", { count: n })}
            </SegmentLink>
          ))}
        </SegmentedGroup>
      ) : null}
      {!allowed ? (
        <ErrorState title={t("restricted")} />
      ) : !parsed.success ? (
        <ErrorState title={t("unavailable")} />
      ) : !groups.length ? (
        <EmptyState title={t("empty")} />
      ) : (
        groups.map((currency) => {
          const rows = parsed.data.filter((row) => row.currency === currency);
          const sum = (key: "count" | "pipeline_value" | "weighted_value") =>
            rows.reduce((total, row) => total + Number(row[key]), 0);
          return (
            <Card key={currency}>
              <CardHeader title={currency} />
              <CardBody className="space-y-5">
                <div className="grid gap-3 sm:grid-cols-3">
                  <StatCard
                    color="money"
                    icon={<Banknote />}
                    label={t("pipeline")}
                    value={formatCurrency(sum("pipeline_value"), currency, locale)}
                  />
                  <StatCard
                    color="progress"
                    icon={<Scale />}
                    label={t("weighted")}
                    value={formatCurrency(sum("weighted_value"), currency, locale)}
                  />
                  <StatCard
                    color="people"
                    icon={<Handshake />}
                    label={t("deals")}
                    value={formatNumber(sum("count"), locale)}
                  />
                </div>
                <BarChartView
                  data={rows.map((row) => ({
                    bucket: t(row.bucket),
                    pipeline: Number(row.pipeline_value),
                    weighted: Number(row.weighted_value),
                  }))}
                  xKey="bucket"
                  bars={[
                    { key: "pipeline", label: t("pipeline") },
                    { key: "weighted", label: t("weighted") },
                  ]}
                  currency={currency}
                  height={240}
                />
                <div className="overflow-x-auto" role="region" aria-label={t("title") + " · " + currency} tabIndex={0}>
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
                      {rows.map((row) => (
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
          );
        })
      )}
    </OptimusCreateFrame>
  );
}
