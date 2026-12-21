import { Download } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { BarChartView, DonutChartView } from "@/components/charts";
import { DateRangeFilter } from "@/components/shared/date-range-filter";
import { buttonClass } from "@/components/ui/button";
import { Card, CardBody, ChartCard } from "@/components/ui/card";
import { EmptyState, ErrorState } from "@/components/ui/feedback";
import { OptimusCommercialHeader } from "@/features/platform/optimus-commercial-ui";
import { getLeadSources, getPipelines, localizedName, memberOptions } from "@/features/crm/lookups";
import { ReportFilters, SavedViews, SaveViewButton } from "@/features/reports/components";
import { Link } from "@/i18n/navigation";
import { requirePermission } from "@/lib/auth/workspace";
import { buildQueryString, first, rangeFromParams, type SearchParams } from "@/lib/list-params";
import { can } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { cn, formatCurrency, formatNumber } from "@/lib/utils";

const REPORTS = [
  "leads_by_status",
  "lead_sources",
  "conversion",
  "pipeline",
  "won_lost",
  "sales_performance",
  "forecast",
  "quotations",
  "activities",
  "team_performance",
] as const;
type ReportKey = (typeof REPORTS)[number];

const CURRENCY_COLUMNS = new Set(["value", "weighted_value", "won_value"]);

export async function generateMetadata() {
  const t = await getTranslations("reports");
  return { title: t("title") };
}

export default async function ReportsPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<SearchParams>;
}) {
  const { locale } = await params;
  const ctx = await requirePermission("reports.read");
  const t = await getTranslations("reports");
  const sp = await searchParams;
  const report = (REPORTS.find((r) => r === first(sp.report)) ?? "leads_by_status") as ReportKey;
  const { from, to } = rangeFromParams(sp, 90);
  const filters = Object.fromEntries(
    ["owner_id", "pipeline_id", "source_id"]
      .map((k) => [k, first(sp[k.replace("_id", "")]) ?? null])
      .filter(([, v]) => v && /^[0-9a-f-]{36}$/.test(v)),
  );
  const supabase = await createClient();
  const orgId = ctx.organization.id;
  const [{ data, error }, owners, pipelines, sources, { data: views }] = await Promise.all([
    supabase.rpc("crm_report", {
      p_org: orgId,
      p_report: report,
      p_from: from.toISOString(),
      p_to: to.toISOString(),
      p_filters: filters,
    }),
    memberOptions(orgId),
    getPipelines(orgId),
    getLeadSources(orgId),
    supabase
      .from("saved_views")
      .select("id, name, query")
      .eq("organization_id", orgId)
      .eq("entity", "report")
      .order("created_at"),
  ]);
  const rows = ((data as { rows: Record<string, string | number | null>[] } | null)?.rows ?? []) as Record<
    string,
    string | number | null
  >[];
  const columns = rows[0] ? Object.keys(rows[0]).filter((k) => !["sort_order"].includes(k)) : [];
  const numeric = columns.filter(
    (c) =>
      c !== "label" &&
      rows.some((r) => typeof r[c] === "number" || (typeof r[c] === "string" && /^-?\d+(\.\d+)?$/.test(String(r[c])))),
  );
  const chartKey = numeric.find((c) => CURRENCY_COLUMNS.has(c)) ?? numeric[0];
  const labelKey = columns.includes("label") ? "label" : columns[0];
  const chartData = rows.map((r) => ({
    ...r,
    [chartKey ?? "x"]: Number(r[chartKey ?? "x"] ?? 0),
    label: String(r[labelKey ?? "label"] ?? r.internal_status ?? "—"),
  }));
  const fmt = (col: string, v: unknown) =>
    v === null || v === undefined
      ? "—"
      : CURRENCY_COLUMNS.has(col)
        ? formatCurrency(Number(v), ctx.organization.currency, locale)
        : typeof v === "number" || /^-?\d+(\.\d+)?$/.test(String(v))
          ? formatNumber(Number(v), locale)
          : String(v);

  return (
    <>
      <OptimusCommercialHeader
        list
        area="analytics"
        title={t("title")}
        description={t("subtitle")}
        actions={
          <>
            <DateRangeFilter />
            <SaveViewButton entity="report" viewType="report" />
            {can(ctx, "reports.export") ? (
              <a href={`/api/reports/${report}${buildQueryString(sp, {})}`} className={buttonClass("outline", "sm")}>
                <Download />
                {t("exportCsv")}
              </a>
            ) : null}
          </>
        }
      />
      <Card className="mb-4 min-w-0">
        <CardBody className="space-y-3">
          <SavedViews
            views={(views ?? []) as { id: string; name: string; query: Record<string, string> }[]}
            basePath="/app/reports"
          />
          <ReportFilters
            owners={owners}
            pipelines={pipelines.map((p) => ({ value: p.id, label: p.name }))}
            sources={sources.map((s) => ({ value: s.id, label: localizedName(s, locale) }))}
          />
        </CardBody>
      </Card>
      <div className="grid min-w-0 gap-4 xl:grid-cols-[minmax(0,13rem)_minmax(0,1fr)]">
        <nav
          aria-label={t("title")}
          className="flex min-w-0 flex-wrap gap-1.5 rounded-xl border border-border bg-surface p-2 xl:flex-col xl:self-start"
        >
          {REPORTS.map((r) => (
            <Link
              key={r}
              href={`/app/reports${buildQueryString(sp, { report: r })}`}
              aria-current={r === report ? "page" : undefined}
              className={cn(
                "min-h-10 rounded-md px-3 py-2 text-sm break-words",
                r === report
                  ? "bg-primary-soft font-medium text-primary-soft-foreground"
                  : "text-muted hover:bg-surface-muted hover:text-foreground",
              )}
            >
              {t(r)}
            </Link>
          ))}
        </nav>
        <div className="min-w-0 space-y-4">
          {error ? (
            <Card>
              <ErrorState
                title={t(report)}
                body={locale === "ar" ? "تعذّر تحميل التقرير." : "Could not load this report."}
              />
            </Card>
          ) : rows.length === 0 ? (
            <Card>
              <EmptyState title={t(report)} />
            </Card>
          ) : (
            <>
              {chartKey ? (
                <ChartCard title={t(report)}>
                  <figure className="min-w-0">
                    {report === "quotations" || report === "activities" ? (
                      <DonutChartView data={chartData} nameKey="label" valueKey={chartKey} height={280} />
                    ) : (
                      <BarChartView
                        data={chartData}
                        xKey="label"
                        bars={[{ key: chartKey, label: chartKey.replace(/_/g, " ") }]}
                        currency={CURRENCY_COLUMNS.has(chartKey) ? ctx.organization.currency : undefined}
                        height={300}
                      />
                    )}
                    <figcaption className="sr-only">
                      {rows.map((r) => `${r[labelKey ?? "label"]}: ${r[chartKey]}`).join("; ")}
                    </figcaption>
                  </figure>
                </ChartCard>
              ) : null}
              <Card className="min-w-0">
                <div className="overflow-x-auto" role="region" aria-label={t(report)} tabIndex={0}>
                  <table className="w-full text-sm">
                    <caption className="sr-only">{t(report)}</caption>
                    <thead className="bg-surface-muted/60 text-xs text-muted">
                      <tr>
                        {columns.map((c) => (
                          <th
                            key={c}
                            scope="col"
                            className={cn(
                              "px-4 py-2 font-medium capitalize",
                              numeric.includes(c) ? "text-end" : "text-start",
                            )}
                          >
                            {c.replace(/_/g, " ")}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {rows.map((r, i) => (
                        <tr key={i}>
                          {columns.map((c) => (
                            <td key={c} className={cn("px-4 py-2", numeric.includes(c) && "tabular text-end")}>
                              {fmt(c, r[c])}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </Card>
            </>
          )}
        </div>
      </div>
    </>
  );
}
