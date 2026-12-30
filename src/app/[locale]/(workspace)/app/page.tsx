import { PageHeader } from "@/components/ui/page-header";
import { loadSecurityAlerts, WorkspaceSecurityAlerts } from "@/features/dashboard/workspace-security-alerts";
import { WorkspaceFirstSteps } from "@/features/dashboard/workspace-first-steps";
import { dashboardLeadSourceRows } from "@/features/dashboard/workspace-dashboard-lead-source-model";
import { dashboardQuotationApprovalCounts } from "@/features/dashboard/workspace-dashboard-quotation-approval-counts";
import { dashboardPeriodCounts } from "@/features/dashboard/workspace-dashboard-period-counts";
import { dashboardDealAverages } from "@/features/dashboard/workspace-dashboard-deal-averages-model";
import { WorkspaceDashboardDirectoryCounts } from "@/features/dashboard/workspace-dashboard-directory-counts";
import { WorkspaceDashboardMonthlyTarget } from "@/features/dashboard/workspace-dashboard-monthly-target";
import { WorkspaceDashboardCapacity } from "@/features/dashboard/workspace-dashboard-capacity";
import { canExportDashboardSummary } from "@/features/dashboard/workspace-dashboard-summary-export";
import { WorkspaceDashboardComparison } from "@/features/dashboard/workspace-dashboard-comparison";
import {
  previousDashboardPeriod,
  type DashboardComparisonKey,
} from "@/features/dashboard/workspace-dashboard-comparison-model";
import { WorkspaceWelcomeCard } from "@/features/profile/workspace-welcome-card";
import { workspaceDashboardLeaderboard } from "@/features/dashboard/workspace-dashboard-leaderboard-model";
import { formatMonthlyForecastAmount } from "@/features/reports/monthly-target-forecast-model";
import { dashboardWidgetHref } from "@/features/dashboard/workspace-dashboard-widget-links";
import { leadSourceFieldsVisible, reportFieldsAllowed } from "@/features/reports/field-visibility";
import { manageWorkspacePresets } from "@/components/data-table/workspace-preset-action";
import {
  WorkspaceDashboardApprovals,
  WorkspaceDashboardNotifications,
} from "@/features/dashboard/workspace-dashboard-attention";
import { dashboardPanelPeople } from "@/features/dashboard/workspace-panel-people";
import type { DashboardMetric } from "@/features/reports/metric-definitions";
import { quotationContentVisible } from "@/features/quotations/pdf-model";
import { firstName } from "@/lib/first-name";
import { MetricInfo } from "@/features/reports/metric-info";
import { numberCards, type NumberCard } from "@/features/dashboard/workspace-number-cards";
import { PanelRows, PanelTitle } from "@/features/dashboard/workspace-panel-parts";
import { WorkspaceWidgetLayout } from "@/features/dashboard/workspace-widget-layout-view";
import { optionalPanelIds } from "@/features/dashboard/workspace-widget-layout";
import type { ChartPanelData } from "@/features/dashboard/workspace-chart-panel";
import { dashboardBrowserKey } from "@/features/dashboard/workspace-widget-layout";
import { permittedPanelIds, dashboardRecentVisible, dashboardView } from "@/features/crm/workspace-dashboard-view";
import {
  Download,
  AlertCircle,
  CalendarClock,
  CheckCircle2,
  CircleDollarSign,
  FileClock,
  Handshake,
  Magnet,
  Percent,
  ReceiptText,
  TrendingUp,
  Trophy,
  UserCheck,
  XCircle,
} from "lucide-react";
import { getTranslations } from "next-intl/server";
import { AreaChartView, BarChartView, DonutChartView } from "@/components/charts";
import { DateRangeFilter } from "@/components/shared/date-range-filter";
import { DataRefreshButton } from "@/components/shared/data-refresh-button";
import { Avatar } from "@/components/ui/avatar";
import { Button, buttonClass } from "@/components/ui/button";
import { DropdownMenu } from "@/components/ui/overlay";
import { Card, CardBody, CardHeader, ChartCard, StatCard } from "@/components/ui/card";
import { Alert, EmptyState, ErrorState } from "@/components/ui/feedback";
import { dashboardPreviewCopy } from "@/features/platform/dashboard-preview-release-copy";
import { Link } from "@/i18n/navigation";
import { getAccessSummary } from "@/lib/auth/session";
import { getWorkspace } from "@/lib/auth/workspace";
import { go } from "@/lib/auth/redirect";
import { landingRoutes, WORKSPACE_ENTRY } from "@/features/profile/workspace-landing-model";
import { rangeFromParams, type SearchParams } from "@/lib/list-params";
import { can, canWrite, fieldAccess, scopeOf } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { formatCompactCurrency, formatCurrency, formatDateTime, formatNumber, formatRelative } from "@/lib/utils";

type InvoiceSums = {
  currency: string;
  open_total: number;
  open_count: number;
  overdue_total: number;
  overdue_count: number;
  received_month: number;
};
type Dashboard = {
  leads: {
    total: number;
    new: number;
    qualified: number;
    converted_in_period: number;
    cohort_size: number;
    cohort_converted: number;
  };
  deals: {
    active: number;
    won: number;
    lost: number;
    won_value: number;
    pipeline_value: number;
    weighted_value: number;
  };
  quotations: { pending_approval: number; awaiting_customer: number; accepted_in_period: number };
  activities: {
    upcoming: number;
    overdue: number;
    upcoming_list: {
      id: string;
      type: string;
      subject: string;
      at: string | null;
      priority: string;
      lead_id: string | null;
      deal_id: string | null;
      contact_id: string | null;
    }[];
  };
  leads_by_status: { name: string; color: string; count: number }[];
  lead_sources: { name: string; count: number; converted: number }[];
  pipeline_by_stage: { name: string; count: number; value: number }[];
  leaderboard?: unknown;
  leaderboard_available?: unknown;
  leaderboard_scope?: unknown;
  won_trend: { month: string; value: number; count: number }[];
  recent: { type: string; id: string; label: string; at: string }[];
};

export async function generateMetadata() {
  const t = await getTranslations("dashboard");
  return { title: t("title") };
}

export default async function DashboardPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<SearchParams>;
}) {
  const { locale } = await params;
  const ctx = await getWorkspace();
  if (!can(ctx, landingRoutes.dashboard.permission)) return go(WORKSPACE_ENTRY);
  const summary = await getAccessSummary();
  const t = await getTranslations("dashboard");
  const tn = await getTranslations("nav");
  const common = await getTranslations("common");
  const exportText = await getTranslations("reportExtras");
  const ta = await getTranslations("activities.types");
  const sp = await searchParams;
  const { from, to, days } = rangeFromParams(sp, 90);
  const supabase = await createClient();
  const widgetCopy = await getTranslations("workspaceDashboardWidgets");
  const visibility = dashboardView(ctx);
  const { leads: showLeads, deals: showDeals, quotations: showQuotes, activities: showActivities } = visibility;
  const org = { p_org: ctx.organization.id };
  const period = { ...org, p_from: from.toISOString(), p_to: to.toISOString() };
  const sizeVisible = visibility.dealWon;
  const cycleVisible =
    visibility.dealActive &&
    fieldAccess(ctx, "deal", "won_at") !== "hidden" &&
    fieldAccess(ctx, "deal", "created_at") !== "hidden";
  const compare = sp.compare === "previous";
  const comparisonKeys: DashboardComparisonKey[] = [];
  if (showLeads && fieldAccess(ctx, "lead", "created_at") !== "hidden") comparisonKeys.push("newLeads");
  if (showLeads && fieldAccess(ctx, "lead", "converted_at") !== "hidden") comparisonKeys.push("convertedLeads");
  if (visibility.dealWon) comparisonKeys.push("wonDeals");
  if (visibility.dealLost) comparisonKeys.push("lostDeals");
  const prior = previousDashboardPeriod(from, to);
  const unqualifiedVisible =
    showLeads && ["id", "status_id", "archived_at"].every((field) => fieldAccess(ctx, "lead", field) !== "hidden");
  const approvalsVisible =
    showQuotes && ["id", "internal_status"].every((field) => fieldAccess(ctx, "quotation", field) !== "hidden");
  // None of these needs another one's answer, so they are asked for together and the page waits only once.
  const [
    { data, error },
    preview,
    chosenLayout,
    averageResult,
    directoryResult,
    previousResult,
    unqualifiedResult,
    approvalResult,
    invoiceSums,
  ] = await Promise.all([
    supabase.rpc("crm_dashboard", { p_org: ctx.organization.id, p_from: from.toISOString(), p_to: to.toISOString() }),
    supabase.rpc("workspace_dashboard_preview_enabled", { p_org: ctx.organization.id }),
    manageWorkspacePresets("dashboard", dashboardBrowserKey(ctx.organization.id, ctx.userId), { op: "load_default" }),
    sizeVisible || cycleVisible ? supabase.rpc("workspace_dashboard_deal_averages", period) : null,
    visibility.contacts || visibility.companies ? supabase.rpc("workspace_dashboard_directory_counts", org) : null,
    compare && comparisonKeys.length && prior
      ? supabase.rpc("crm_dashboard", { ...org, p_from: prior.from.toISOString(), p_to: prior.to.toISOString() })
      : null,
    unqualifiedVisible ? supabase.rpc("workspace_dashboard_unqualified_leads", org) : null,
    approvalsVisible ? supabase.rpc("workspace_dashboard_quotation_approval_counts", org) : null,
    showQuotes && quotationContentVisible(ctx) ? supabase.rpc("sales_invoice_summary", org) : null,
  ]);
  const defaultLayout =
    chosenLayout.status === "ok" && chosenLayout.view && "order" in chosenLayout.view ? chosenLayout.view : null;
  const previewNotice =
    !preview.error && preview.data === true ? <Alert>{dashboardPreviewCopy(locale).preview}</Alert> : null;
  const d = data as Dashboard | null;
  const fetchedAt = !error && d ? new Date() : null;
  const cur = ctx.organization.currency;
  const tz = ctx.organization.timezone;
  const greetName = firstName(summary?.full_name ?? "");

  const capacityCopy = await getTranslations("settings");
  const targetCopy = await getTranslations("workspaceDashboardMonthlyTarget");
  const copy = await getTranslations("workspaceDashboardScope");
  const startText = await getTranslations("dashboardStart");
  const widgetHref = (widget: Parameters<typeof dashboardWidgetHref>[0]) =>
    dashboardWidgetHref(widget, visibility, days, (report) => reportFieldsAllowed(ctx, report));
  const myDayHref = widgetHref("myDay");
  const wonLostHref = widgetHref("wonTrend");
  const info = (metric: DashboardMetric, name: string) => (
    <MetricInfo metric={metric} name={name} listed={visibility.reports} />
  );
  const reportAction = (widget: Parameters<typeof dashboardWidgetHref>[0], title: string, metric: DashboardMetric) => {
    const href = widgetHref(widget);
    const label = locale === "ar" ? "فتح التقرير" : "Open report";
    return (
      <>
        {info(metric, title)}
        {href ? (
          <Link href={href} className={buttonClass("outline", "sm")} aria-label={label + ": " + title}>
            {label}
          </Link>
        ) : null}
      </>
    );
  };
  const averageText = await getTranslations("workspaceDashboardDealAverages");
  const averages = dashboardDealAverages(averageResult?.error ? null : averageResult?.data);
  const directoryText = await getTranslations("workspaceDashboardDirectory");
  const directoryPanel =
    visibility.contacts || visibility.companies ? (
      <WorkspaceDashboardDirectoryCounts
        raw={directoryResult?.error ? null : directoryResult?.data}
        locale={locale}
        contacts={visibility.contacts}
        companies={visibility.companies}
      />
    ) : null;
  const comparisonText = await getTranslations("workspaceDashboardComparison");
  const previous = d && !error ? previousResult : null;
  const header = (
    <>
      <PageHeader
        title={greetName ? t("greeting", { name: greetName }) : t("title")}
        actions={
          <>
            {showLeads || showDeals || showQuotes ? <DateRangeFilter /> : null}
            {comparisonKeys.length && !compare ? (
              <Link href={"/app?range=" + days + "&compare=previous"} className={buttonClass("outline", "sm")}>
                {comparisonText("show")}
              </Link>
            ) : null}
            {d && !error && canExportDashboardSummary(ctx) ? (
              <DropdownMenu
                trigger={
                  <Button variant="outline" size="sm">
                    <Download aria-hidden />
                    {common("exportMenu")}
                  </Button>
                }
                items={[
                  { label: common("export"), href: "/api/reports/dashboard-summary?range=" + days },
                  ...(["xlsx", "pdf"] as const).map((format) => ({
                    label: exportText(format),
                    href: `/api/reports/dashboard-summary?range=${days}&format=${format}&lang=${locale === "ar" ? "ar" : "en"}`,
                  })),
                ]}
              />
            ) : null}
            <DataRefreshButton />
          </>
        }
        hero
        className="mb-3"
      />
      <p className="mb-4 text-13 text-muted">
        {copy(visibility.scope)} · {t("scopeNote")}
        {visibility.dealValue ? " " + t("currencyNote", { currency: cur }) : ""}
        {fetchedAt ? (
          <>
            <span aria-hidden> · </span>
            {locale === "ar" ? "وقت جلب البيانات:" : "Data fetched:"}{" "}
            <time dateTime={fetchedAt.toISOString()}>{formatDateTime(fetchedAt.toISOString(), locale, tz)}</time>
          </>
        ) : null}
      </p>
    </>
  );

  if (!d || error) {
    return (
      <>
        {header}
        {previewNotice}
        {error ? <ErrorState title={t("loadError")} /> : <EmptyState title={t("title")} body={t("scopeNote")} />}
      </>
    );
  }

  const empty = d.leads.total === 0 && d.deals.active === 0 && d.deals.won === 0 && d.recent.length === 0;
  const conversion =
    d.leads.cohort_size > 0 ? Math.round((d.leads.cohort_converted / d.leads.cohort_size) * 1000) / 10 : 0;

  const quick = [
    canWrite(ctx, "leads.create") && { href: "/app/leads/new", label: tn("leads"), icon: Magnet },
    canWrite(ctx, "deals.create") && { href: "/app/deals/new", label: tn("deals"), icon: Handshake },
    canWrite(ctx, "quotations.create") && { href: "/app/quotations/new", label: tn("quotations"), icon: FileClock },
    canWrite(ctx, "activities.create") && {
      href: "/app/activities?new=1",
      label: tn("activities"),
      icon: CalendarClock,
    },
  ].filter(Boolean) as { href: string; label: string; icon: typeof Magnet }[];

  const recentHref = (r: { type: string; id: string }) =>
    `/app/${r.type === "lead" ? "leads" : r.type === "deal" ? "deals" : "quotations"}/${r.id}`;
  const recent = d.recent.filter((r) => dashboardRecentVisible(visibility, r.type));
  const unqualifiedValue = unqualifiedResult?.data;
  const unqualifiedCount =
    !unqualifiedResult?.error &&
    typeof unqualifiedValue === "number" &&
    Number.isSafeInteger(unqualifiedValue) &&
    unqualifiedValue >= 0
      ? unqualifiedValue
      : null;
  const scopeName = (permission: Parameters<typeof scopeOf>[1]) => {
    const scope = scopeOf(ctx, permission);
    return scope === "own" || scope === "team" || scope === "all" ? startText("scope." + scope) : undefined;
  };
  const whose = {
    leads: scopeName("leads.read"),
    deals: scopeName("deals.read"),
    quotations: scopeName("quotations.read"),
    mine: startText("scope.own"),
  };
  const periodCounts = dashboardPeriodCounts(ctx, d);
  // The closer look reuses the figures this page already loaded and is allowed to show.
  const leadParts = (name: string) => ({
    name,
    measure: t("leadsByStatus"),
    shape: "parts" as const,
    points: d.leads_by_status.map((row) => ({ label: row.name, value: row.count })),
    href: `/${locale}/app/leads`,
  });
  const sourceParts = (name: string) =>
    leadSourceFieldsVisible(ctx)
      ? {
          name,
          explanation: t("conversionHint"),
          measure: t("leadSources"),
          shape: "parts" as const,
          points: d.lead_sources.map((row) => ({ label: row.name, value: row.count })),
        }
      : undefined;
  const pipelineParts = (name: string) =>
    visibility.dealPipeline
      ? {
          name,
          measure: t("pipelineByStage"),
          shape: "parts" as const,
          currency: cur,
          points: d.pipeline_by_stage.map((row) => ({ label: row.name, value: row.value })),
          href: `/${locale}/app/deals/board`,
        }
      : undefined;
  const wonSeries = (name: string) => ({
    name,
    measure: t("wonTrend"),
    shape: "trend" as const,
    currency: cur,
    points: d.won_trend.map((row) => ({ label: row.month, value: row.value })),
  });
  const wonCount = (name: string) => ({
    ...wonSeries(name),
    currency: undefined,
    points: d.won_trend.map((row) => ({ label: row.month, value: row.count })),
  });
  const leadMetrics = numberCards(
    showLeads ? (
      <>
        <StatCard
          scope={whose.leads}
          key="totalLeads"
          color="people"
          label={t("totalLeads")}
          info={info("totalLeads", t("totalLeads"))}
          value={formatNumber(d.leads.total, locale)}
          icon={<Magnet />}
          href={`/${locale}/app/leads`}
        />
        <StatCard
          scope={whose.leads}
          key="newLeads"
          color="people"
          detail={leadParts(t("newLeads"))}
          label={t("newLeads")}
          info={info("newLeads", t("newLeads"))}
          value={formatNumber(d.leads.new, locale)}
          icon={<TrendingUp />}
        />
        <StatCard
          scope={whose.leads}
          key="qualifiedLeads"
          color="people"
          detail={leadParts(t("qualifiedLeads"))}
          label={t("qualifiedLeads")}
          info={info("qualifiedLeads", t("qualifiedLeads"))}
          value={formatNumber(d.leads.qualified, locale)}
          icon={<UserCheck />}
          tone="success"
        />
        {unqualifiedCount !== null ? (
          <StatCard
            scope={whose.leads}
            key="unqualifiedLeads"
            color="people"
            label={t("unqualifiedLeads")}
            info={info("unqualifiedLeads", t("unqualifiedLeads"))}
            value={formatNumber(unqualifiedCount, locale)}
            hint={t("unqualifiedLeadsHint")}
            icon={<XCircle />}
            tone="warning"
          />
        ) : null}
        {periodCounts.converted !== null ? (
          <StatCard
            scope={whose.leads}
            key="convertedLeads"
            color="people"
            label={t("convertedLeads")}
            info={info("convertedLeads", t("convertedLeads"))}
            value={formatNumber(periodCounts.converted, locale)}
            hint={t("periodCountHint")}
            icon={<CheckCircle2 />}
            tone="success"
          />
        ) : null}
        <StatCard
          scope={whose.leads}
          key="conversionRate"
          color="people"
          detail={sourceParts(t("conversionRate"))}
          label={t("conversionRate")}
          info={info("conversionRate", t("conversionRate"))}
          value={`${formatNumber(conversion, locale)}%`}
          hint={t("conversionHint")}
          icon={<Percent />}
        />
      </>
    ) : null,
  );
  const dealMetrics = numberCards(
    visibility.dealActive ? (
      <>
        <StatCard
          scope={whose.deals}
          key="activeDeals"
          color="money"
          label={t("activeDeals")}
          info={info("activeDeals", t("activeDeals"))}
          value={formatNumber(d.deals.active, locale)}
          icon={<Handshake />}
          href={`/${locale}` + widgetHref("activeDeals")}
        />
        {visibility.dealValue ? (
          <StatCard
            scope={whose.deals}
            key="pipelineValue"
            color="money"
            detail={pipelineParts(t("pipelineValue"))}
            label={t("pipelineValue")}
            info={info("pipelineValue", t("pipelineValue"))}

            value={formatCompactCurrency(d.deals.pipeline_value, cur, locale)}
            icon={<CircleDollarSign />}
          />
        ) : null}
        {visibility.dealWeighted ? (
          <StatCard
            scope={whose.deals}
            key="expectedRevenue"
            color="money"
            detail={pipelineParts(t("expectedRevenue"))}
            label={t("expectedRevenue")}
            info={info("expectedRevenue", t("expectedRevenue"))}
            value={formatCompactCurrency(d.deals.weighted_value, cur, locale)}
            hint={t("expectedHint")}
            icon={<TrendingUp />}
          />
        ) : null}
        {visibility.dealWon ? (
          <StatCard
            scope={whose.deals}
            key="wonValue"
            color="money"
            detail={wonSeries(t("wonValue"))}
            label={t("wonValue")}
            info={info("wonValue", t("wonValue"))}
            value={formatCompactCurrency(d.deals.won_value, cur, locale)}
            hint={`${t("wonDeals")}: ${d.deals.won}${visibility.dealLost ? ` · ${t("lostDeals")}: ${d.deals.lost}` : ""}`}
            icon={<Trophy />}
            tone="success"
          />
        ) : null}
        {periodCounts.won !== null ? (
          <StatCard
            scope={whose.deals}
            key="wonDeals"
            color="money"
            detail={wonCount(t("wonDeals"))}
            label={t("wonDeals")}
            info={info("wonDeals", t("wonDeals"))}
            value={formatNumber(periodCounts.won, locale)}
            hint={t("periodCountHint")}
            icon={<Trophy />}
            tone="success"
          />
        ) : null}
        {periodCounts.lost !== null ? (
          <StatCard
            scope={whose.deals}
            key="lostDeals"
            color="money"
            label={t("lostDeals")}
            info={info("lostDeals", t("lostDeals"))}
            value={formatNumber(periodCounts.lost, locale)}
            hint={t("periodCountHint")}
            icon={<XCircle />}
            tone="danger"
          />
        ) : null}
        {sizeVisible ? (
          <StatCard
            scope={whose.deals}
            key="size"
            color="money"
            label={averageText("size")}
            info={info("averageDealSize", averageText("size"))}
            value={
              averages.size?.value != null
                ? formatCurrency(averages.size.value, cur, locale)
                : averageText(averages.size?.count === 0 ? "empty" : "unavailable")
            }
            hint={averageText("sizeHint", { currency: cur })}
            icon={<CircleDollarSign />}
          />
        ) : null}
        {cycleVisible ? (
          <StatCard
            scope={whose.deals}
            key="cycle"
            color="money"
            label={averageText("cycle")}
            info={info("averageCycle", averageText("cycle"))}
            value={
              averages.cycle?.days != null
                ? averageText("days", { days: Number(averages.cycle.days) })
                : averageText(averages.cycle?.count === 0 ? "empty" : "unavailable")
            }
            hint={averageText("cycleHint")}
            icon={<CalendarClock />}
          />
        ) : null}
      </>
    ) : null,
  );
  const approvalCounts = dashboardQuotationApprovalCounts(approvalResult?.error ? null : approvalResult?.data);
  const approvalText = await getTranslations("quotations.internal");
  const acceptedQuotes = d.quotations?.accepted_in_period;
  // The workspace currency only, like the other money cards. Other currencies are on the Invoices page.
  const invoices = ((invoiceSums?.data ?? []) as InvoiceSums[]).find((row) => row.currency === cur);
  const quoteMetrics = numberCards(
    showQuotes ? (
      <>
        <StatCard
          scope={whose.quotations}
          key="pendingApproval"
          color="documents"
          label={t("pendingApproval")}
          info={info("pendingApproval", t("pendingApproval"))}
          value={formatNumber(d.quotations.pending_approval, locale)}
          icon={<FileClock />}
          tone="warning"
          href={`/${locale}/app/quotations?internal=pending_approval`}
        />
        <StatCard
          scope={whose.quotations}
          key="awaitingCustomer"
          color="documents"
          label={t("awaitingCustomer")}
          info={info("awaitingCustomer", t("awaitingCustomer"))}
          value={formatNumber(d.quotations.awaiting_customer, locale)}
          icon={<CheckCircle2 />}
          href={`/${locale}/app/quotations?customer=sent`}
        />
        {approvalCounts.map(({ key, value }) => (
          <StatCard
            scope={whose.quotations}
            key={key}
            color="documents"
            label={approvalText(key)}
            value={formatNumber(value, locale)}
            hint={t("currentInternalApprovalHint")}
            icon={key === "approved" ? <CheckCircle2 /> : key === "rejected" ? <XCircle /> : <FileClock />}
            tone={key === "approved" ? "success" : key === "rejected" ? "danger" : "warning"}
          />
        ))}
        {visibility.quoteAccepted &&
        typeof acceptedQuotes === "number" &&
        Number.isSafeInteger(acceptedQuotes) &&
        acceptedQuotes >= 0 ? (
          <StatCard
            scope={whose.quotations}
            key="acceptedQuotations"
            color="documents"
            label={t("acceptedQuotations")}
            info={info("acceptedQuotations", t("acceptedQuotations"))}
            value={formatNumber(acceptedQuotes, locale)}
            hint={t("acceptedQuotationsHint")}
            icon={<CheckCircle2 />}
            tone="success"
          />
        ) : null}
        {invoices ? (
          <StatCard
            scope={whose.quotations}
            key="openInvoices"
            color="money"
            label={t("openInvoices")}
            value={formatCurrency(invoices.open_total, cur, locale)}
            hint={t("openInvoicesHint", { count: invoices.open_count })}
            icon={<ReceiptText />}
            href={`/${locale}/app/invoices?status=open`}
          />
        ) : null}
        {invoices ? (
          <StatCard
            scope={whose.quotations}
            key="overdueInvoices"
            color="money"
            label={t("overdueInvoices")}
            value={formatCurrency(invoices.overdue_total, cur, locale)}
            hint={t("overdueInvoicesHint", { count: invoices.overdue_count })}
            icon={<AlertCircle />}
            tone={invoices.overdue_count ? "danger" : "success"}
            href={`/${locale}/app/invoices?status=overdue`}
          />
        ) : null}
        {invoices ? (
          <StatCard
            scope={whose.quotations}
            key="receivedInvoices"
            color="money"
            label={t("receivedInvoices")}
            value={formatCurrency(invoices.received_month, cur, locale)}
            hint={t("receivedInvoicesHint")}
            icon={<CheckCircle2 />}
            tone="success"
            href={`/${locale}/app/invoices`}
          />
        ) : null}
      </>
    ) : null,
  );
  const activityMetrics = numberCards(
    showActivities ? (
      <>
        <StatCard
          scope={whose.mine}
          key="upcomingActivities"
          color="time"
          label={t("upcomingActivities")}
          info={info("upcomingActivities", t("upcomingActivities"))}
          value={formatNumber(d.activities.upcoming, locale)}
          icon={<CalendarClock />}
        />
        <StatCard
          scope={whose.mine}
          key="overdueTasks"
          color="time"
          label={t("overdueTasks")}
          info={info("overdueTasks", t("overdueTasks"))}
          value={formatNumber(d.activities.overdue, locale)}
          icon={d.activities.overdue ? <AlertCircle /> : <CheckCircle2 />}
          tone={d.activities.overdue ? "danger" : "success"}
          hint={locale === "ar" ? "قائمة المتأخرات حسب يوم مساحة العمل" : "Overdue queue uses the workspace day"}
          href={`/${locale}` + widgetHref("myOverdue")}
        />
      </>
    ) : null,
  );
  const pipeline = visibility.dealPipeline ? (
    <ChartCard
      className="min-w-0 lg:col-span-2"
      title={t("pipelineByStage")}
      actions={reportAction("pipeline", t("pipelineByStage"), "pipelineByStage")}
      summary={d.pipeline_by_stage
        .map((s) => `${s.name}: ${s.count} (${formatCurrency(s.value, cur, locale)})`)
        .join("; ")}
    >
      {d.pipeline_by_stage.some((s) => s.count > 0) ? (
        <BarChartView
          data={d.pipeline_by_stage}
          xKey="name"
          bars={[{ key: "value", label: t("pipelineValue") }]}
          currency={cur}
        />
      ) : (
        <EmptyState title={t("pipelineByStage")} body={tn("deals")} />
      )}
    </ChartCard>
  ) : null;
  const agenda = showActivities ? (
    <Card>
      <CardHeader
        title={<PanelTitle>{t("myAgenda")}</PanelTitle>}
        actions={
          <Link href={myDayHref!} className={buttonClass("outline", "sm")}>
            {tn("myDay")}
          </Link>
        }
      />
      <ul className="divide-y divide-border lg:max-h-85 lg:overflow-auto" tabIndex={0} aria-label={t("myAgenda")}>
        {d.activities.upcoming_list.length === 0 ? (
          <li className="px-5 py-10 text-center text-sm text-muted">{t("nothingDue")}</li>
        ) : null}
        <PanelRows>
          {d.activities.upcoming_list.map((a) => {
            const overdue = a.at && new Date(a.at) < new Date();
            return (
              <li key={a.id}>
                <Link href="/app/my-day" className="flex items-start gap-3 px-5 py-3 hover:bg-surface-muted/60">
                  <span
                    className={`mt-1 size-2 shrink-0 rounded-full ${overdue ? "bg-danger" : "bg-primary"}`}
                    aria-hidden
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium">{a.subject}</span>
                    <span className={`text-xs ${overdue ? "text-danger" : "text-muted"}`}>
                      {ta(a.type as "task")} · {a.at ? formatDateTime(a.at, locale, tz) : "—"}
                    </span>
                  </span>
                </Link>
              </li>
            );
          })}
        </PanelRows>
      </ul>
    </Card>
  ) : null;
  const status = showLeads ? (
    <ChartCard
      title={t("leadsByStatus")}
      actions={reportAction("leadStatus", t("leadsByStatus"), "leadsByStatus")}
      summary={d.leads_by_status.map((s) => `${s.name}: ${s.count}`).join("; ")}
    >
      <BarChartView
        data={d.leads_by_status}
        xKey="name"
        bars={[{ key: "count", label: tn("leads") }]}
        colorKey="color"
        horizontal
        height={240}
      />
    </ChartCard>
  ) : null;
  const sourceRows = showLeads && leadSourceFieldsVisible(ctx) ? dashboardLeadSourceRows(d.lead_sources) : null;
  const sources =
    showLeads && leadSourceFieldsVisible(ctx) ? (
      <Card className="min-w-0">
        <CardHeader
          title={t("leadSources")}
          description={t("leadSourcesDescription")}
          actions={reportAction("leadSources", t("leadSources"), "leadSources")}
        />
        {!sourceRows ? (
          <CardBody>
            <p role="alert" className="text-sm text-danger">
              {t("leadSourcesUnavailable")}
            </p>
          </CardBody>
        ) : (
          <>
            <p className="px-5 pt-3 text-xs text-muted">{t("leadSourcesTotal", { count: sourceRows.length })}</p>
            <div className="max-h-80 overflow-auto" tabIndex={0} role="region" aria-label={t("leadSources")}>
              <table className="w-full text-sm">
                <caption className="sr-only">{t("leadSources")}</caption>
                <thead className="sticky top-0 bg-surface text-xs text-muted">
                  <tr>
                    <th scope="col" className="px-5 py-2 text-start font-medium">
                      {t("leadSourceName")}
                    </th>
                    <th scope="col" className="px-3 py-2 text-end font-medium">
                      {tn("leads")}
                    </th>
                    <th scope="col" className="px-3 py-2 text-end font-medium">
                      {t("convertedLeads")}
                    </th>
                    <th scope="col" className="px-5 py-2 text-end font-medium">
                      {t("conversionRate")}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {sourceRows.map((s) => (
                    <tr key={s.name}>
                      <td className="px-5 py-2">{s.name}</td>
                      <td className="tabular px-3 py-2 text-end">{formatNumber(s.count, locale)}</td>
                      <td className="tabular px-3 py-2 text-end">{formatNumber(s.converted, locale)}</td>
                      <td className="tabular px-5 py-2 text-end text-muted">
                        {s.rate === null ? "—" : formatNumber(s.rate, locale) + "%"}
                      </td>
                    </tr>
                  ))}
                  {sourceRows.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="px-5 py-8 text-center text-muted">
                        {t("leadSourcesEmpty")}
                      </td>
                    </tr>
                  ) : null}
                </tbody>
              </table>
            </div>
          </>
        )}
      </Card>
    ) : null;
  const ranked = workspaceDashboardLeaderboard(d);
  const leaderboard = visibility.leaderboard ? (
    <Card>
      <CardHeader
        title={<PanelTitle>{t("leaderboard")}</PanelTitle>}
        description={
          ranked
            ? t("leaderboardDescription", {
                scope: t(ranked.scope === "team" ? "leaderboardTeamScope" : "leaderboardAllScope"),
                currency: cur,
                days,
              })
            : undefined
        }
        actions={reportAction("leaderboard", t("leaderboard"), "leaderboard")}
      />
      {!ranked ? (
        <p role="status" className="px-5 py-8 text-center text-sm text-muted">
          {t("leaderboardUnavailable")}
        </p>
      ) : (
        <ol className="divide-y divide-border">
          {ranked.rows.length === 0 ? (
            <li className="px-5 py-8 text-center text-sm text-muted">{t("leaderboardEmpty")}</li>
          ) : null}
          <PanelRows>
            {ranked.rows.map((r) => (
              <li key={r.owner_id} className="flex flex-wrap items-center gap-3 px-5 py-2.5">
                <span className="tabular min-w-4 text-xs font-semibold text-subtle">
                  {formatNumber(r.rank, locale)}
                </span>
                <Avatar name={r.name || t("leaderboardUnnamed")} size="sm" />
                <span className="min-w-28 flex-1 text-sm break-words">{r.name || t("leaderboardUnnamed")}</span>
                <span className="text-xs text-muted">{t("leaderboardWins", { count: r.won_count })}</span>
                <bdi className="tabular text-sm font-medium">
                  {formatMonthlyForecastAmount(r.won_value, cur, locale)}
                </bdi>
              </li>
            ))}
          </PanelRows>
        </ol>
      )}
    </Card>
  ) : null;
  const won = visibility.dealWon ? (
    <ChartCard
      className="min-w-0 lg:col-span-2"
      title={t("wonTrend")}
      actions={reportAction("wonTrend", t("wonTrend"), "wonTrend")}
      summary={d.won_trend.map((m) => `${m.month}: ${formatCurrency(m.value, cur, locale)}`).join("; ")}
    >
      <AreaChartView
        data={d.won_trend}
        xKey="month"
        areas={[{ key: "value", label: t("wonValue") }]}
        currency={cur}
        height={220}
      />
    </ChartCard>
  ) : null;
  const recentPanel =
    showLeads || showDeals || showQuotes ? (
      <Card>
        <CardHeader title={<PanelTitle>{t("recentActivity")}</PanelTitle>} />
        <ul className="divide-y divide-border">
          <PanelRows>
            {recent.map((r) => (
              <li key={`${r.type}-${r.id}`}>
                <Link
                  href={recentHref(r)}
                  className="flex items-center justify-between gap-3 px-5 py-2.5 hover:bg-surface-muted/60"
                >
                  <span className="min-w-0 truncate text-sm">{r.label}</span>
                  <span className="shrink-0 text-xs text-muted">{formatRelative(r.at, locale)}</span>
                </Link>
              </li>
            ))}
          </PanelRows>
        </ul>
      </Card>
    ) : null;
  const conversionPanel = visibility.leadConversion ? (
    <Card>
      <CardHeader
        title={widgetCopy("leadConversion")}
        description={widgetCopy("leadConversionHint", { days })}
        actions={info("conversionRate", t("conversionRate"))}
      />
      <CardBody>
        {d.leads.cohort_size > 0 ? (
          <>
            <DonutChartView
              nameKey="name"
              valueKey="value"
              data={[
                { name: t("convertedLeads"), value: d.leads.cohort_converted },
                { name: widgetCopy("notConverted"), value: d.leads.cohort_size - d.leads.cohort_converted },
              ]}
            />
            <p className="text-center text-sm text-muted">
              {widgetCopy("conversionSummary", {
                converted: formatNumber(d.leads.cohort_converted, locale),
                total: formatNumber(d.leads.cohort_size, locale),
              })}
            </p>
          </>
        ) : (
          <p className="text-sm text-muted">{widgetCopy("noLeads")}</p>
        )}
      </CardBody>
    </Card>
  ) : null;
  const conversionSeries = [
    { key: "converted", label: t("convertedLeads") },
    { key: "open", label: widgetCopy("notConverted") },
  ];
  const charts: Record<string, ChartPanelData | undefined> = {
    pipeline: visibility.dealPipeline
      ? {
          rows: d.pipeline_by_stage.map((s) => ({ name: s.name, value: Number(s.value) })),
          valueLabel: t("pipelineValue"),
          currency: cur,
          actions: reportAction("pipeline", t("pipelineByStage"), "pipelineByStage"),
        }
      : undefined,
    "lead-status": showLeads
      ? {
          rows: d.leads_by_status.map((s) => ({ name: s.name, value: Number(s.count) })),
          valueLabel: tn("leads"),
          actions: reportAction("leadStatus", t("leadsByStatus"), "leadsByStatus"),
        }
      : undefined,
    "lead-sources": sourceRows
      ? {
          rows: sourceRows.map((s) => ({ name: s.name, value: s.count })),
          stack: {
            series: conversionSeries,
            rows: sourceRows.map((s) => ({ name: s.name, converted: s.converted, open: s.count - s.converted })),
          },
          valueLabel: tn("leads"),
          description: t("leadSourcesDescription"),
          actions: reportAction("leadSources", t("leadSources"), "leadSources"),
        }
      : undefined,
    "won-trend": visibility.dealWon
      ? {
          rows: d.won_trend.map((m) => ({ name: m.month, value: Number(m.value) })),
          valueLabel: t("wonValue"),
          currency: cur,
          actions: reportAction("wonTrend", t("wonTrend"), "wonTrend"),
        }
      : undefined,
    "lead-conversion": visibility.leadConversion
      ? {
          rows: [
            { name: t("convertedLeads"), value: d.leads.cohort_converted },
            { name: widgetCopy("notConverted"), value: d.leads.cohort_size - d.leads.cohort_converted },
          ],
          stack: {
            series: conversionSeries,
            rows: [
              {
                name: tn("leads"),
                converted: d.leads.cohort_converted,
                open: d.leads.cohort_size - d.leads.cohort_converted,
              },
            ],
          },
          valueLabel: tn("leads"),
          description: widgetCopy("leadConversionHint", { days }),
          actions: info("conversionRate", t("conversionRate")),
        }
      : undefined,
  };
  const [people, libraryCopy] = await Promise.all([dashboardPanelPeople(ctx), getTranslations("panelLibrary")]);
  const placeable = permittedPanelIds(ctx);
  const performanceReport = {
    "employee-performance": "leaderboard",
    "team-performance": null,
    "department-performance": "departments",
    "branch-performance": "branches",
    "campaign-performance": "campaigns",
  } as const;
  const optional = optionalPanelIds
    .filter((id) => placeable.includes(id))
    .map((id) => {
      const label = libraryCopy(`name.${id}`);
      const report = performanceReport[id];
      const href = report ? widgetHref(report) : null;
      const chart: ChartPanelData = {
        rows: [],
        ...(id === "campaign-performance"
          ? { valueLabel: tn("leads"), stack: { series: conversionSeries, rows: [] } }
          : { valueLabel: t("wonValue"), currency: cur }),
        actions: href ? (
          <Link
            href={href}
            className={buttonClass("outline", "sm")}
            aria-label={libraryCopy("report", { name: label })}
          >
            {libraryCopy("openReport")}
          </Link>
        ) : undefined,
      };
      return { id, label, node: null, chart };
    });
  // One message at a time: what to do first in an empty workspace, otherwise security, then the tour.
  const securityAlerts = await loadSecurityAlerts(ctx, summary?.aal);
  const firstSteps = empty
    ? [
        canWrite(ctx, "settings.manage") && {
          href: "/app/setup",
          text: startText("setup"),
          hint: startText("setupHint"),
        },
        canWrite(ctx, "team.manage") && { href: "/app/team", text: startText("team"), hint: startText("teamHint") },
        canWrite(ctx, "leads.create") && {
          href: "/app/leads/new",
          text: startText("lead"),
          hint: startText("leadHint"),
        },
        canWrite(ctx, "leads.import") && {
          href: "/app/leads/import",
          text: startText("import"),
          hint: startText("importHint"),
        },
      ].filter((step): step is { href: string; text: string; hint: string } => Boolean(step))
    : [];
  const widgets = (...entries: [string, string, React.ReactNode, NumberCard[]?][]) =>
    entries
      .filter(([, , node]) => node !== null)
      .map(([id, label, node, cards]) => ({ id, label, node, cards, chart: charts[id] }));
  return (
    <>
      {header}
      {previewNotice}
      {firstSteps.length ? (
        <WorkspaceFirstSteps steps={firstSteps} title={startText("title")} body={startText("body")} />
      ) : securityAlerts ? (
        <WorkspaceSecurityAlerts alerts={securityAlerts} scope={dashboardBrowserKey(ctx.organization.id, ctx.userId)} />
      ) : (
        <div data-first-message="tour">
          <WorkspaceWelcomeCard mode="dashboard" workspace={ctx} />
        </div>
      )}
      {compare && comparisonKeys.length ? (
        <WorkspaceDashboardComparison
          locale={locale}
          timezone={tz}
          current={d}
          previous={previous?.data}
          from={from}
          to={to}
          allowed={comparisonKeys}
          failed={Boolean(previous?.error)}
          range={days}
        />
      ) : null}
      <WorkspaceWidgetLayout
        defaultLayout={defaultLayout}
        starter
        days={days}
        version={fetchedAt?.toISOString() ?? ""}
        people={people}
        optional={optional}
        canExport={canExportDashboardSummary(ctx)}
        scope={dashboardBrowserKey(ctx.organization.id, ctx.userId)}
        groups={[
          {
            id: "metrics",
            label: t("title"),
            className: "metric-strip",
            widgets: widgets(
              ["lead-metrics", t("widgetLeadMetrics"), leadMetrics.node, leadMetrics.cards],
              ["deal-metrics", t("widgetDealMetrics"), dealMetrics.node, dealMetrics.cards],
              ["quote-metrics", t("widgetQuoteMetrics"), quoteMetrics.node, quoteMetrics.cards],
              ["activity-metrics", t("widgetActivityMetrics"), activityMetrics.node, activityMetrics.cards],
            ),
          },
          {
            id: "attention",
            className:
              "mt-4 grid min-w-0 grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-[repeat(auto-fit,minmax(min(100%,17rem),1fr))]",
            widgets: widgets(
              [
                "approvals",
                widgetCopy("approvals"),
                visibility.approvals ? <WorkspaceDashboardApprovals ctx={ctx} locale={locale} /> : null,
              ],
              [
                "notifications",
                widgetCopy("notifications"),
                <WorkspaceDashboardNotifications key="notifications" ctx={ctx} locale={locale} />,
              ],
              ["lead-conversion", widgetCopy("leadConversion"), conversionPanel],
            ),
          },
          {
            id: "pipeline-agenda",
            className: showDeals ? "mt-4 grid min-w-0 grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-3" : "mt-4",
            widgets: widgets(["pipeline", t("pipelineByStage"), pipeline], ["agenda", t("myAgenda"), agenda]),
          },
          {
            id: "leads",
            className: showLeads
              ? "mt-4 grid min-w-0 grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-[repeat(auto-fit,minmax(min(100%,24rem),1fr))]"
              : "mt-4",
            widgets: widgets(
              ["lead-status", t("leadsByStatus"), status],
              ["lead-sources", t("leadSources"), sources],
              ["leaderboard", t("leaderboard"), leaderboard],
            ),
          },
          {
            id: "wins-recent",
            className: showDeals ? "mt-4 grid min-w-0 grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-3" : "mt-4",
            widgets: widgets(["won-trend", t("wonTrend"), won], ["recent", t("recentActivity"), recentPanel]),
          },
          {
            id: "directory",
            className: "mt-4 min-w-0",
            widgets: widgets(["directory-metrics", directoryText("title"), directoryPanel]),
          },
          {
            id: "monthly-target-group",
            className: "mt-4 min-w-0",
            widgets: widgets([
              "monthly-target",
              targetCopy("title"),
              visibility.monthlyTarget ? <WorkspaceDashboardMonthlyTarget ctx={ctx} locale={locale} /> : null,
            ]),
          },
          {
            id: "capacity",
            className: "mt-4 min-w-0",
            widgets: widgets([
              "subscription-capacity",
              capacityCopy("subscription"),
              visibility.subscriptionCapacity ? <WorkspaceDashboardCapacity ctx={ctx} locale={locale} /> : null,
            ]),
          },
        ]}
      />
      {quick.length || (wonLostHref && visibility.dealLost && d.deals.lost > 0) ? (
        <Card className="mt-4">
          <CardHeader title={t("quickActions")} />
          <CardBody className="flex flex-wrap gap-2">
            {quick.map((q) => (
              <Link key={q.href} href={q.href} className={buttonClass("outline", "sm")}>
                <q.icon />+ {q.label}
              </Link>
            ))}
            {wonLostHref && visibility.dealLost && d.deals.lost > 0 ? (
              <Link href={wonLostHref} className={buttonClass("ghost", "sm")}>
                <XCircle />
                {t("lostDeals")}
              </Link>
            ) : null}
          </CardBody>
        </Card>
      ) : null}
    </>
  );
}
