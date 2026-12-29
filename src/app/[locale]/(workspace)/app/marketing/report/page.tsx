import { ArrowRightLeft, BadgeCheck, Banknote, Download, Trophy, Users } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { BarChartView } from "@/components/charts";
import { Button, buttonClass } from "@/components/ui/button";
import { Card, CardHeader, ChartCard, StatCard } from "@/components/ui/card";
import { EmptyState, ErrorState } from "@/components/ui/feedback";
import { FormField } from "@/components/ui/form-field";
import { DateInput } from "@/components/ui/input";
import { PageHeader } from "@/components/ui/page-header";
import { SegmentedGroup, SegmentLink } from "@/components/ui/segmented";
import {
  availableMarketingDimensions,
  marketingColumns,
  marketingPeriod,
  marketingRate,
} from "@/features/marketing/marketing-report-model";
import { marketingGroupLabel, readMarketingReport, workspaceToday } from "@/features/marketing/marketing-report-read";
import { requirePermission } from "@/lib/auth/workspace";
import { first, type SearchParams } from "@/lib/list-params";
import { can } from "@/lib/permissions";
import { formatCurrency, formatNumber } from "@/lib/utils";

const path = "/app/marketing/report";
const CHART_GROUPS = 12;
const look = {
  leads: { icon: Users, color: "people" },
  qualified: { icon: BadgeCheck, color: "progress" },
  converted: { icon: ArrowRightLeft, color: "documents" },
  won: { icon: Trophy, color: "time" },
  won_value: { icon: Banknote, color: "money" },
} as const;

export async function generateMetadata() {
  return { title: (await getTranslations("marketingReport"))("title") };
}

export default async function MarketingReportPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<SearchParams>;
}) {
  const ctx = await requirePermission("marketing.read");
  const [{ locale }, query, t] = await Promise.all([params, searchParams, getTranslations("marketingReport")]);
  const available = availableMarketingDimensions(ctx);
  if (!available.length) notFound();
  const dimension = available.find((key) => key === first(query.by)) ?? available[0]!;
  const today = workspaceToday(ctx.organization.timezone);
  const period = marketingPeriod(first(query.from), first(query.to), today);
  const [report, label] = await Promise.all([
    period ? readMarketingReport(ctx, dimension, period) : null,
    marketingGroupLabel(dimension, locale),
  ]);
  const search = (by: string) =>
    "?" + new URLSearchParams({ by, ...(period ? { from: period.from, to: period.to } : {}) }).toString();
  const columns = report ? marketingColumns(report.rows) : [];
  // Totals are honest only when every group is loaded; one lead belongs to one group.
  const whole = report !== null && report.groups <= report.rows.length;
  const most = Math.max(1, ...(report?.rows ?? []).map((row) => row.leads));
  const percent = new Intl.NumberFormat(locale, { style: "percent", maximumFractionDigits: 1 });
  return (
    <>
      <PageHeader
        title={t("title")}
        description={t("description")}
        actions={
          report?.rows.length && can(ctx, "reports.read") && can(ctx, "reports.export") ? (
            <a
              href={"/api/reports/marketing" + search(dimension) + "&lang=" + (locale === "ar" ? "ar" : "en")}
              className={buttonClass("outline", "sm")}
            >
              <Download aria-hidden />
              {t("export")}
            </a>
          ) : null
        }
      />
      <div className="mb-5 flex flex-wrap items-end justify-between gap-4 rounded-xl border border-border bg-surface p-4 shadow-xs">
        <div className="min-w-0">
          <p className="mb-1.5 text-sm font-medium">{t("groupBy")}</p>
          <SegmentedGroup label={t("groupBy")}>
            {available.map((key) => (
              <SegmentLink key={key} active={key === dimension} href={path + search(key)}>
                {t(`by.${key}`)}
              </SegmentLink>
            ))}
          </SegmentedGroup>
        </div>
        <form method="get" className="flex flex-wrap items-end gap-3">
          <input type="hidden" name="by" value={dimension} />
          <FormField label={t("from")}>
            <DateInput name="from" required max={today} defaultValue={period?.from} />
          </FormField>
          <FormField label={t("to")}>
            <DateInput name="to" required defaultValue={period?.to} />
          </FormField>
          <Button type="submit" variant="outline">
            {t("show")}
          </Button>
        </form>
      </div>
      {!period ? (
        <Card>
          <ErrorState title={t("invalid")} />
        </Card>
      ) : !report ? (
        <Card>
          <ErrorState title={t("unavailable")} />
        </Card>
      ) : !report.rows.length ? (
        <Card>
          <EmptyState title={t("empty")} />
        </Card>
      ) : (
        <div className="space-y-5">
          {whole ? (
            <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
              {columns.map((key) => {
                const points = report.rows
                  .map((row) => ({ label: label(row.label), value: Number(row[key] ?? 0) }))
                  .filter((point) => point.value > 0)
                  .sort((a, b) => b.value - a.value);
                const total = points.reduce((sum, point) => sum + point.value, 0);
                const rate =
                  key === "converted"
                    ? marketingRate(
                        total,
                        report.rows.reduce((sum, row) => sum + row.leads, 0),
                      )
                    : null;
                const Icon = look[key].icon;
                return (
                  <StatCard
                    key={key}
                    label={t(`column.${key}`)}
                    value={
                      key === "won_value" ? formatCurrency(total, report.currency, locale) : formatNumber(total, locale)
                    }
                    hint={rate === null ? undefined : t("column.rate") + ": " + percent.format(rate)}
                    icon={<Icon />}
                    color={look[key].color}
                    detail={{
                      name: t(`column.${key}`),
                      explanation: t("hint"),
                      measure: t(`column.${key}`),
                      shape: "parts",
                      currency: key === "won_value" ? report.currency : undefined,
                      points: points.slice(0, 10),
                    }}
                  />
                );
              })}
            </div>
          ) : null}
          <ChartCard title={t("chartTitle", { group: t(`by.${dimension}`) })} description={t("hint")}>
            <BarChartView
              data={report.rows.slice(0, CHART_GROUPS).map((row) => ({
                group: label(row.label),
                leads: row.leads,
                ...(row.converted === null ? {} : { converted: row.converted }),
              }))}
              xKey="group"
              bars={(["leads", "converted"] as const)
                .filter((key) => columns.includes(key))
                .map((key) => ({ key, label: t(`column.${key}`) }))}
              horizontal
              wholeNumbers
              color={1}
              height={Math.max(180, Math.min(CHART_GROUPS, report.rows.length) * 40 + 50)}
            />
            {report.rows.length > CHART_GROUPS ? <p className="text-13 text-muted">{t("chartLimit")}</p> : null}
          </ChartCard>
          <Card>
            <CardHeader title={t("tableTitle")} />
            <div className="overflow-x-auto px-2 pb-2 sm:px-3" role="region" aria-label={t("tableTitle")} tabIndex={0}>
              <table className="w-full min-w-max text-sm" aria-label={t("title")}>
                <thead>
                  <tr className="border-b border-border">
                    <th scope="col" className="px-2 py-2.5 text-start text-13 font-medium text-muted">
                      {t(`by.${dimension}`)}
                    </th>
                    {columns.map((key) => (
                      <th key={key} scope="col" className="px-2 py-2.5 text-end text-13 font-medium text-muted">
                        {t(`column.${key}`)}
                      </th>
                    ))}
                    {columns.includes("converted") ? (
                      <th scope="col" className="px-2 py-2.5 text-end text-13 font-medium text-muted">
                        {t("column.rate")}
                      </th>
                    ) : null}
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {report.rows.map((row, index) => {
                    const rate = marketingRate(row.converted, row.leads);
                    return (
                      <tr key={(row.label ?? "") + index}>
                        <th scope="row" className="px-2 py-2.5 text-start font-medium">
                          <bdi>{label(row.label)}</bdi>
                        </th>
                        {columns.map((key) => (
                          <td key={key} className="px-2 py-2.5 text-end tabular-nums">
                            {key === "leads" ? (
                              <span className="inline-flex items-center gap-2">
                                <span aria-hidden className="hidden h-1.5 w-20 rounded-full bg-surface-sunken sm:block">
                                  <span
                                    className="block h-full rounded-full bg-(--chart-2)"
                                    style={{ width: (row.leads / most) * 100 + "%" }}
                                  />
                                </span>
                                {formatNumber(row.leads, locale)}
                              </span>
                            ) : key === "won_value" ? (
                              formatCurrency(Number(row.won_value), report.currency, locale)
                            ) : (
                              formatNumber(row[key] ?? 0, locale)
                            )}
                          </td>
                        ))}
                        {columns.includes("converted") ? (
                          <td className="px-2 py-2.5 text-end text-muted tabular-nums">
                            {rate === null ? "—" : percent.format(rate)}
                          </td>
                        ) : null}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            {report.groups > report.rows.length || report.other_currency ? (
              <div className="space-y-1 border-t border-border px-5 py-3 text-13 text-muted">
                {report.groups > report.rows.length ? <p>{t("limit")}</p> : null}
                {report.other_currency ? (
                  <p>{t("otherCurrency", { count: report.other_currency, currency: report.currency })}</p>
                ) : null}
              </div>
            ) : null}
          </Card>
        </div>
      )}
    </>
  );
}
