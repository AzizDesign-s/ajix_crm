import { PageHeader } from "@/components/ui/page-header";
import { TeamSalesTargetPanel } from "@/features/reports/team-sales-target-panel";
import { ReportFigures } from "@/features/reports/report-figures";
import { reportGroups } from "@/features/reports/report-figures-model";
import { ReportNav } from "@/features/reports/report-nav";
import { ReportTools } from "@/features/reports/report-tools";
import {
  INVOICE_VALUE_COLUMNS,
  orderInvoiceColumns,
  savedReportHref,
} from "@/features/reports/workspace-saved-report-model";
import { FiscalSalesTargetPanel } from "@/features/reports/fiscal-sales-target-panel";
import { MonthlySalesTargetPanel } from "@/features/reports/monthly-sales-target-panel";
import { ChevronDown, Download, FileSpreadsheet, FileText, GitCompareArrows } from "lucide-react";
import { reportValueNames } from "@/features/reports/report-value-names";
import {
  leadSourceFieldsVisible,
  reportFieldsAllowed,
  reportUsesLeadSourceFilter,
  reportUsesPipelineFilter,
} from "@/features/reports/field-visibility";
import { getTranslations } from "next-intl/server";
import { BarChartView, DonutChartView } from "@/components/charts";
import { DateRangeFilter } from "@/components/shared/date-range-filter";
import { Button, buttonClass } from "@/components/ui/button";
import { DropdownMenu } from "@/components/ui/overlay";
import { Card, ChartCard } from "@/components/ui/card";
import { EmptyState, ErrorState } from "@/components/ui/feedback";
import { getLeadSources, getLeadStatuses, getAllPipelines, localizedName, memberOptions } from "@/features/crm/lookups";
import { ReportFilters } from "@/features/reports/components";
import { WORKSPACE_REPORTS as REPORTS } from "@/features/reports/workspace-saved-report-model";
import {
  reportHasDateRange,
  savedCustomReportHref,
  workspaceReportRange,
} from "@/features/reports/workspace-report-range-model";
import { WorkspaceReportDatePicker } from "@/features/reports/workspace-report-date-picker";
import { needsSafeDirectory } from "@/features/crm/workspace-safe-directory-model";
import { ReportComparisonCard } from "@/features/reports/report-comparison-card";
import { compareReportRows, previousReportPeriod } from "@/features/reports/workspace-report-comparison-model";
import { reportRowHref } from "@/features/reports/workspace-report-drilldown";
import { WorkspaceReportReminders } from "@/features/reports/workspace-report-reminders";
import { WorkspaceSharedReports } from "@/features/reports/workspace-shared-reports";
import { WorkspaceSavedReports } from "@/features/reports/workspace-saved-reports";
import { Link } from "@/i18n/navigation";
import { requirePermission } from "@/lib/auth/workspace";
import { buildQueryString, first, type SearchParams } from "@/lib/list-params";
import { can, fieldAccess } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { zonedDate } from "@/lib/zoned-day";
import { cn, formatCurrency, formatNumber } from "@/lib/utils";

type ReportKey = (typeof REPORTS)[number];

const CURRENCY_COLUMNS = new Set(["value", "weighted_value", "won_value", "accepted_value", ...INVOICE_VALUE_COLUMNS]);
const MONTHLY = new Set<ReportKey>(["conversion", "revenue_by_month", "customer_invoices"]);
/** Long name lists read better as horizontal bars; the table below still shows every row. */
const RANKED = new Set<ReportKey>([
  "customer_value",
  "companies_by_industry",
  "product_performance",
  "campaign_performance",
  "department_performance",
  "branch_performance",
  "employee_workload",
]);
const CHART_ROWS = 15;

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
  const tc = await getTranslations("common");
  const tx = await getTranslations("reportExtras");
  const td = await getTranslations("metricDefinitions");
  const sp = await searchParams;
  const report = (REPORTS.find((r) => r === first(sp.report)) ?? "leads_by_status") as ReportKey;
  const period = workspaceReportRange(sp, report, new Date(), ctx.organization.timezone);
  const dateScoped = reportHasDateRange(report);
  const ar = locale === "ar";
  const filters = Object.fromEntries(
    ["owner_id", "pipeline_id", ...(reportUsesLeadSourceFilter(report) ? ["source_id"] : [])]
      .map((k) => [k, first(sp[k.replace("_id", "")]) ?? null])
      .filter(([, v]) => v && /^[0-9a-f-]{36}$/.test(v)),
  );
  const allowed = reportFieldsAllowed(ctx, report, Boolean(filters.owner_id), Boolean(filters.source_id));
  const sourceVisible = leadSourceFieldsVisible(ctx);
  const showSource = sourceVisible && reportUsesLeadSourceFilter(report);
  const blockedSourceFilter = Boolean(filters.source_id) && reportUsesLeadSourceFilter(report) && !sourceVisible;
  const showOwner = reportFieldsAllowed(ctx, report, true);
  const supabase = await createClient();
  const orgId = ctx.organization.id;
  const loadReportDefinitions = async () => {
    const current = await supabase.rpc("workspace_saved_report_definitions", { p_org: orgId });
    if (!current.error || !["PGRST202", "42883"].includes(current.error.code))
      return { ...current, custom: !current.error };
    const legacy = await supabase.rpc("workspace_saved_reports", { p_org: orgId });
    return { ...legacy, custom: false };
  };
  const comparing = first(sp.compare) === "previous" && dateScoped && allowed && Boolean(period);
  const earlier = comparing && period ? previousReportPeriod(period) : null;
  const leadLinks = can(ctx, "leads.read") && !needsSafeDirectory(ctx);
  const [{ data, error }, owners, pipelines, sources, savedReports, before, statuses, reminders] = await Promise.all([
    allowed && period
      ? supabase.rpc("crm_report", {
          p_org: orgId,
          p_report: report,
          p_from: period.from,
          p_to: period.to,
          p_filters: filters,
        })
      : Promise.resolve({ data: null, error: { message: "Restricted report" } }),
    memberOptions(orgId),
    getAllPipelines(orgId),
    sourceVisible ? getLeadSources(orgId) : Promise.resolve([]),
    loadReportDefinitions(),
    earlier
      ? supabase.rpc("crm_report", {
          p_org: orgId,
          p_report: report,
          p_from: earlier.from,
          p_to: earlier.to,
          p_filters: filters,
        })
      : Promise.resolve(null),
    leadLinks && report === "leads_by_status" ? getLeadStatuses(orgId) : Promise.resolve([]),
    supabase.rpc("workspace_report_reminders", { p_org: orgId, p_operation: "list" }),
  ]);
  const rows = ((data as { rows: Record<string, string | number | null>[] } | null)?.rows ?? []) as Record<
    string,
    string | number | null
  >[];
  const keys = orderInvoiceColumns(rows[0] ? Object.keys(rows[0]).filter((k) => k !== "sort_order") : []);
  const numeric = keys.filter(
    (c) =>
      c !== "label" &&
      rows.some((r) => typeof r[c] === "number" || (typeof r[c] === "string" && /^-?\d+(\.\d+)?$/.test(String(r[c])))),
  );
  // Names come before figures. Some reports are described by two statuses instead of one name.
  const described = keys
    .filter((c) => !numeric.includes(c))
    .sort((a, b) => Number(b === "label") - Number(a === "label"));
  const columns = [...described, ...numeric];
  const chartKey = numeric.find((c) => CURRENCY_COLUMNS.has(c)) ?? numeric[0];
  const largest = chartKey ? Math.max(0, ...rows.map((row) => Number(row[chartKey] ?? 0))) : 0;
  const allowedKinds = REPORTS.filter((r) => reportFieldsAllowed(ctx, r));
  const savedLinks = (savedReports.data ?? []).flatMap(
    (view: {
      id: string;
      name: string;
      report_kind: string;
      range_days: number | null;
      range_start?: string | null;
      range_end?: string | null;
    }) => {
      const href =
        allowedKinds.some((kind) => kind === view.report_kind) &&
        (view.range_days === null
          ? savedCustomReportHref(view.report_kind, view.range_start, view.range_end)
          : savedReportHref(view.report_kind, view.range_days));
      return href ? [{ key: view.id, label: view.name, href }] : [];
    },
  );
  const valueName = await reportValueNames(report, orgId, locale);
  const rowName = (r: (typeof rows)[number]) =>
    (keys.includes("label") ? ["label"] : described)
      .flatMap((c) => (r[c] === null || r[c] === undefined ? [] : [valueName(c, String(r[c]))]))
      .join(" · ") || "—";
  const chartData = rows.map((r) => ({
    ...r,
    [chartKey ?? "x"]: Number(r[chartKey ?? "x"] ?? 0),
    label: rowName(r),
  }));
  const comparison =
    earlier && chartKey && before && !before.error
      ? compareReportRows(rows, (before.data as { rows: typeof rows } | null)?.rows ?? [], numeric, chartKey)
      : null;
  // Months never match between two periods, so only the totals are compared for them.
  const rowComparison = MONTHLY.has(report) ? null : comparison;
  const linkPipeline =
    pipelines.find((p) => (filters.pipeline_id ? p.id === filters.pipeline_id : p.is_default)) ?? undefined;
  const links = rows.map((row) =>
    period
      ? reportRowHref(row, {
          report,
          period,
          filters,
          lists: {
            leads: leadLinks,
            deals: can(ctx, "deals.read") && !needsSafeDirectory(ctx),
            quotations: can(ctx, "quotations.read"),
            activities: can(ctx, "activities.read"),
          },
          leadDates: fieldAccess(ctx, "lead", "created_at") !== "hidden",
          statuses,
          sources,
          owners: owners.map((o) => ({ id: o.value, name: o.label })),
          pipeline: linkPipeline && { id: linkPipeline.id, stages: linkPipeline.stages },
        })
      : null,
  );
  const columnLabel = (column: string) =>
    tx.has(`column.${column}`) ? tx(`column.${column}` as "column.label") : column.replace(/_/g, " ");
  const fmt = (col: string, v: unknown) =>
    v === null || v === undefined
      ? "—"
      : CURRENCY_COLUMNS.has(col)
        ? formatCurrency(Number(v), ctx.organization.currency, locale)
        : typeof v === "number" || /^-?\d+(\.\d+)?$/.test(String(v))
          ? formatNumber(Number(v), locale)
          : valueName(col, String(v));

  return (
    <>
      <PageHeader
        title={t("title")}
        description={t("subtitle")}
        actions={
          <>
            <ReportTools key={report + (period?.from.slice(0, 10) ?? "")}>
              <WorkspaceSavedReports
                report={report}
                days={period?.kind === "rolling" ? period.days : null}
                customDates={period?.kind === "custom" ? { from: period.startDate, to: period.endDate } : undefined}
                customAvailable={savedReports.custom}
                views={savedReports.data ?? []}
                available={!savedReports.error}
                availableKinds={allowedKinds}
              />
              <WorkspaceSharedReports
                org={orgId}
                availableKinds={allowedKinds}
                current={
                  !allowed || !period
                    ? undefined
                    : period.kind === "custom"
                      ? { report, from: period.startDate, to: period.endDate }
                      : { report, days: period.days }
                }
              />
              <WorkspaceReportReminders
                report={report}
                days={allowed && period?.kind === "rolling" ? period.days : null}
                reminders={reminders.error ? null : reminders.data}
                availableKinds={allowedKinds}
              />
            </ReportTools>
            {allowed && period && can(ctx, "reports.export") ? (
              <DropdownMenu
                trigger={
                  <Button type="button" size="sm" variant="outline">
                    <Download aria-hidden />
                    {tx("export")}
                    <ChevronDown aria-hidden />
                  </Button>
                }
                items={(["csv", "xlsx", "pdf"] as const).map((format) => ({
                  label: format === "csv" ? t("exportCsv") : tx(format),
                  icon: format === "pdf" ? <FileText /> : <FileSpreadsheet />,
                  href: `/api/reports/${report}${buildQueryString(sp, { format, lang: locale })}`,
                }))}
              />
            ) : null}
          </>
        }
      />
      <div className="grid min-w-0 gap-4 xl:grid-cols-[minmax(0,13rem)_minmax(0,1fr)]">
        <ReportNav
          label={t("title")}
          choose={tx("choose", { report: t(report) })}
          current={report}
          groups={[
            ...Object.entries(reportGroups).map(([key, kinds]) => ({
              key,
              title: tx(`group.${key as keyof typeof reportGroups}`),
              items: allowedKinds
                .filter((r) => (kinds as readonly string[]).includes(r))
                .map((r) => ({
                  key: r,
                  label: t(r),
                  href: `/app/reports${buildQueryString(sp, { report: r, owner: reportFieldsAllowed(ctx, r, true) ? (first(sp.owner) ?? null) : null, source: sourceVisible && reportUsesLeadSourceFilter(r) ? (first(sp.source) ?? null) : null, ...(!reportHasDateRange(r) ? { range: null, from: null, to: null } : {}) })}`,
                })),
            })),
            {
              key: "saved",
              title: savedLinks.length ? tx("saved") : undefined,
              items: savedLinks,
            },
          ]}
        />
        <div className="min-w-0 space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            {dateScoped ? (
              <>
                <DateRangeFilter />
                <WorkspaceReportDatePicker
                  key={period?.kind === "custom" ? period.from + period.to : report}
                  report={report}
                  initialFrom={period?.kind === "custom" ? period.startDate : undefined}
                  initialTo={period?.kind === "custom" ? period.endDate : undefined}
                />
              </>
            ) : null}
            <ReportFilters
              showPipeline={reportUsesPipelineFilter(report)}
              owners={showOwner ? owners : []}
              showOwner={showOwner}
              pipelines={pipelines.map((p) => ({ value: p.id, label: p.name }))}
              showSource={showSource}
              sources={(showSource ? sources : []).map((s) => ({ value: s.id, label: localizedName(s, locale) }))}
            />
            {dateScoped && allowed && period ? (
              <Link
                href={"/app/reports" + buildQueryString(sp, { compare: comparing ? null : "previous" })}
                className={buttonClass(comparing ? "secondary" : "ghost", "sm")}
              >
                <GitCompareArrows aria-hidden />
                {tx(comparing ? "stopComparing" : "compare")}
              </Link>
            ) : null}
          </div>
          {period?.kind === "custom" ? (
            <p className="text-sm text-muted">
              {ar ? "الفترة المحددة:" : "Selected reporting dates:"}{" "}
              <bdi>
                {period.startDate} – {period.endDate}
              </bdi>
            </p>
          ) : !dateScoped && period ? (
            <p className="text-sm text-muted">
              {ar ? "هذه لقطة حالية لا تخضع لنطاق زمني." : "This is a current snapshot, not filtered by date."}
            </p>
          ) : null}
          {allowed ? (
            <p className="text-sm text-muted">
              {td(`reports.${report}`)}{" "}
              <Link href="/app/reports/definitions" className="text-primary hover:underline">
                {td("all")}
              </Link>
            </p>
          ) : null}
          {error ? (
            <Card>
              <ErrorState
                title={t(report)}
                body={
                  !allowed
                    ? t("restrictedReport")
                    : !period
                      ? ar
                        ? "اختر نطاق تواريخ صالحاً لهذا التقرير."
                        : "Choose a valid date range for this report."
                      : t("loadError")
                }
                action={
                  blockedSourceFilter ? (
                    <Link
                      className={buttonClass("outline", "sm")}
                      href={"/app/reports" + buildQueryString(sp, { owner: null, pipeline: null, source: null })}
                    >
                      {tc("clearFilters")}
                    </Link>
                  ) : allowed && !period ? (
                    <Link
                      className={buttonClass("outline", "sm")}
                      href={"/app/reports" + buildQueryString(sp, { range: null, from: null, to: null })}
                    >
                      {ar ? "إعادة تعيين التواريخ" : "Reset dates"}
                    </Link>
                  ) : undefined
                }
              />
            </Card>
          ) : rows.length === 0 ? (
            <Card>
              <EmptyState title={t(report)} />
            </Card>
          ) : (
            <>
              <ReportFigures
                report={report}
                rows={rows}
                numeric={numeric}
                monthly={MONTHLY.has(report)}
                name={rowName}
                label={columnLabel}
                show={fmt}
                isMoney={(column) => CURRENCY_COLUMNS.has(column)}
                currency={ctx.organization.currency}
                locale={locale}
              />
              {earlier && chartKey ? (
                <ReportComparisonCard
                  comparison={comparison}
                  measure={columnLabel(chartKey)}
                  dates={`${zonedDate(earlier.from, ctx.organization.timezone)} – ${zonedDate(earlier.to, ctx.organization.timezone)}`}
                  show={(value) => fmt(chartKey, value)}
                  locale={locale}
                />
              ) : null}
              {chartKey ? (
                <ChartCard title={t(report)}>
                  <figure className="min-w-0">
                    {report === "quotations" || report === "activities" ? (
                      <DonutChartView data={chartData} nameKey="label" valueKey={chartKey} height={280} />
                    ) : (
                      <BarChartView
                        data={RANKED.has(report) ? chartData.slice(0, CHART_ROWS) : chartData}
                        xKey="label"
                        bars={[{ key: chartKey, label: columnLabel(chartKey) }]}
                        currency={CURRENCY_COLUMNS.has(chartKey) ? ctx.organization.currency : undefined}
                        horizontal={RANKED.has(report)}
                        height={RANKED.has(report) ? Math.max(220, Math.min(rows.length, CHART_ROWS) * 34 + 40) : 300}
                      />
                    )}
                    <figcaption className="sr-only">
                      {rows.map((r) => `${rowName(r)}: ${r[chartKey]}`).join("; ")}
                    </figcaption>
                  </figure>
                </ChartCard>
              ) : null}
              <Card className="min-w-0">
                <div className="relative overflow-x-auto" role="region" aria-label={t(report)} tabIndex={0}>
                  <table className="w-full text-sm">
                    <caption className="sr-only">{t(report)}</caption>
                    <thead className="bg-surface-muted/60 text-xs text-muted">
                      <tr>
                        {columns.map((c) => (
                          <th
                            key={c}
                            scope="col"
                            className={cn("px-4 py-2 font-medium", numeric.includes(c) ? "text-end" : "text-start")}
                          >
                            {columnLabel(c)}
                          </th>
                        ))}
                        {rowComparison ? (
                          <th scope="col" className="px-4 py-2 text-end font-medium">
                            {tx("previousColumn")}
                          </th>
                        ) : null}
                        {links.some(Boolean) ? (
                          <th scope="col" className="px-4 py-2 text-end font-medium">
                            {tx("records")}
                          </th>
                        ) : null}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {rows.map((r, i) => (
                        <tr key={i}>
                          {columns.map((c) => (
                            <td key={c} className={cn("px-4 py-2", numeric.includes(c) && "tabular text-end")}>
                              {fmt(c, r[c])}
                              {c === chartKey && largest > 0 ? (
                                <span
                                  aria-hidden
                                  className="mt-1 block h-1 overflow-hidden rounded-full bg-surface-sunken"
                                >
                                  <span
                                    className="block h-full rounded-full bg-action"
                                    style={{ width: Math.max(0, (Number(r[c] ?? 0) / largest) * 100) + "%" }}
                                  />
                                </span>
                              ) : null}
                            </td>
                          ))}
                          {rowComparison && chartKey ? (
                            <td className="tabular px-4 py-2 text-end">{fmt(chartKey, rowComparison.rows[i])}</td>
                          ) : null}
                          {links.some(Boolean) ? (
                            <td className="px-4 py-2 text-end whitespace-nowrap">
                              {links[i] ? (
                                <Link href={links[i]} className="text-primary hover:underline">
                                  {tx("openRecords")}
                                  <span className="sr-only"> {rowName(r)}</span>
                                </Link>
                              ) : null}
                            </td>
                          ) : null}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {links.some(Boolean) ? <p className="px-4 py-3 text-xs text-muted">{tx("recordsNote")}</p> : null}
                {tx.has(`definition.${report}`) ? (
                  <p className="px-4 py-3 text-xs text-muted">{tx(`definition.${report}` as "definition.pipeline")}</p>
                ) : null}
              </Card>
            </>
          )}
          {allowed && period && report === "sales_performance" ? (
            <>
              <MonthlySalesTargetPanel orgId={orgId} locale={locale} />
              <FiscalSalesTargetPanel orgId={orgId} locale={locale} />
              <TeamSalesTargetPanel org={orgId} locale={locale} />
              <TeamSalesTargetPanel org={orgId} locale={locale} kind="department" />
              <TeamSalesTargetPanel org={orgId} locale={locale} kind="branch" />
            </>
          ) : null}
        </div>
      </div>
    </>
  );
}
