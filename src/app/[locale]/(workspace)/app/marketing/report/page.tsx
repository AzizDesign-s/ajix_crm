import { ChartNoAxesColumn } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { BarChartView } from "@/components/charts";
import { Button, buttonClass } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { EmptyState, ErrorState } from "@/components/ui/feedback";
import { Input } from "@/components/ui/input";
import { LinkTabs } from "@/components/ui/page-header";
import {
  availableMarketingDimensions,
  marketingColumns,
  marketingPeriod,
  marketingRate,
} from "@/features/marketing/marketing-report-model";
import { marketingGroupLabel, readMarketingReport, workspaceToday } from "@/features/marketing/marketing-report-read";
import { Link } from "@/i18n/navigation";
import { requirePermission } from "@/lib/auth/workspace";
import { first, type SearchParams } from "@/lib/list-params";
import { can } from "@/lib/permissions";
import { formatCurrency, formatNumber } from "@/lib/utils";
import { WorkspaceAdminHeader } from "../../workspace-admin-header";

const path = "/app/marketing/report";
const CHART_GROUPS = 12;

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
  const percent = new Intl.NumberFormat(locale, { style: "percent", maximumFractionDigits: 1 });
  return (
    <>
      <WorkspaceAdminHeader
        title={t("title")}
        description={t("description")}
        icon={<ChartNoAxesColumn />}
        actions={
          <>
            {report?.rows.length && can(ctx, "reports.read") && can(ctx, "reports.export") ? (
              <a
                href={"/api/reports/marketing" + search(dimension) + "&lang=" + (locale === "ar" ? "ar" : "en")}
                className={buttonClass("outline", "sm")}
              >
                {t("export")}
              </a>
            ) : null}
            <Link href="/app/marketing?tab=campaigns" className={buttonClass("outline", "sm")}>
              {t("back")}
            </Link>
          </>
        }
      />
      <LinkTabs
        active={dimension}
        className="mb-4"
        tabs={available.map((key) => ({ key, label: t(`by.${key}`), href: path + search(key) }))}
      />
      <Card>
        <CardHeader title={t(`by.${dimension}`)} description={t("hint")} />
        <CardBody className="space-y-4">
          <form method="get" className="flex flex-wrap items-end gap-3">
            <input type="hidden" name="by" value={dimension} />
            <label className="space-y-1 text-sm">
              <span>{t("from")}</span>
              <Input type="date" name="from" required max={today} defaultValue={period?.from} />
            </label>
            <label className="space-y-1 text-sm">
              <span>{t("to")}</span>
              <Input type="date" name="to" required defaultValue={period?.to} />
            </label>
            <Button type="submit" variant="outline">
              {t("show")}
            </Button>
          </form>
          {!period ? (
            <ErrorState title={t("invalid")} />
          ) : !report ? (
            <ErrorState title={t("unavailable")} />
          ) : !report.rows.length ? (
            <EmptyState title={t("empty")} />
          ) : (
            <>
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
                height={Math.max(180, Math.min(CHART_GROUPS, report.rows.length) * 40 + 50)}
              />
              {report.rows.length > CHART_GROUPS ? <p className="text-xs text-muted">{t("chartLimit")}</p> : null}
              <div className="overflow-x-auto">
                <table className="w-full min-w-max text-sm" aria-label={t("title")}>
                  <thead>
                    <tr className="border-b border-border">
                      <th scope="col" className="p-2 text-start">
                        {t(`by.${dimension}`)}
                      </th>
                      {columns.map((key) => (
                        <th key={key} scope="col" className="p-2 text-end">
                          {t(`column.${key}`)}
                        </th>
                      ))}
                      {columns.includes("converted") ? (
                        <th scope="col" className="p-2 text-end">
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
                          <th scope="row" className="p-2 text-start font-medium">
                            <bdi>{label(row.label)}</bdi>
                          </th>
                          {columns.map((key) => (
                            <td key={key} className="p-2 text-end tabular-nums">
                              {key === "won_value"
                                ? formatCurrency(Number(row.won_value), report.currency, locale)
                                : formatNumber(row[key] ?? 0, locale)}
                            </td>
                          ))}
                          {columns.includes("converted") ? (
                            <td className="p-2 text-end text-muted tabular-nums">
                              {rate === null ? "—" : percent.format(rate)}
                            </td>
                          ) : null}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              {report.groups > report.rows.length ? <p className="text-xs text-muted">{t("limit")}</p> : null}
              {report.other_currency ? (
                <p className="text-xs text-muted">
                  {t("otherCurrency", { count: report.other_currency, currency: report.currency })}
                </p>
              ) : null}
            </>
          )}
        </CardBody>
      </Card>
    </>
  );
}
