import { Activity, BarChart3, Boxes, Building2, DollarSign, Download } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { AreaChartView, BarChartView } from "@/components/charts";
import { Card, CardHeader, ChartCard } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { buttonClass } from "@/components/ui/button";
import {
  analyticsCurrencyCopy,
  analyticsCurrencyResult,
  analyticsReportQuery,
  requestedAnalyticsCurrency,
  scopeAnalyticsMonthly,
} from "@/features/platform/analytics-currency";
import { AnalyticsMonthComparison } from "@/features/platform/analytics-month-comparison-view";
import { AnalyticsDrilldownView } from "@/features/platform/analytics-drilldown";
import { analyticsDrilldownCopy } from "@/features/platform/analytics-drilldown-copy";
import { analyticsDrilldownResult } from "@/features/platform/analytics-drilldown-model";
import { ReportData, ReportUnavailable } from "@/features/platform/reporting-components";
import { OptimusChartHelp, OptimusDashboardHero, OptimusMetricTile } from "@/features/platform/optimus-dashboard-ui";
import skin from "@/features/platform/optimus-dashboard.module.css";
import { reportingCopy } from "@/features/platform/reporting-copy";
import { reportMonthLabel, reportMonths, REPORT_MONTHS } from "@/features/platform/reporting";
import { first, type SearchParams } from "@/lib/list-params";
import { Link } from "@/i18n/navigation";
import { requirePlatform } from "@/lib/auth/platform";
import { createClient } from "@/lib/supabase/server";
import { canPlatform } from "@/lib/permissions";
import { formatCurrency, formatDate, formatNumber } from "@/lib/utils";

type Analytics = {
  monthly: {
    month: string;
    new_organizations: number;
    collected: number;
    invoiced: number;
    churn_events: number;
    renewals: number;
    users_joined: number;
  }[];
  module_adoption: { key: string; name: string; active_organizations: number }[];
  engagement: { id: string; name: string; active_users: number; records_30d: number }[];
  churn_risk: { id: string; name: string; status: string; current_period_end: string | null; indicator: string }[];
};

export async function generateMetadata() {
  const t = await getTranslations("nav");
  return { title: t("analytics") };
}

export default async function AnalyticsPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<SearchParams>;
}) {
  const { locale } = await params;
  const access = await requirePlatform("analytics.read");
  const canReadOrganizations = canPlatform(access, "organizations.read");
  const t = await getTranslations("admin");
  const tn = await getTranslations("nav");
  const tc = await getTranslations("common");
  const c = reportingCopy(locale);
  const query = await searchParams;
  const pMonths = reportMonths(first(query.months));
  const requestedCurrency = requestedAnalyticsCurrency(first(query.currency));
  const page = "/admin/analytics?" + analyticsReportQuery(pMonths, requestedCurrency);
  const currencyCopy = analyticsCurrencyCopy(locale);
  const supabase = await createClient();
  const [analytics, moneyResult] = await Promise.all([
    supabase.rpc("platform_analytics", { p_months: pMonths }),
    supabase.rpc("platform_analytics_currency", { p_months: pMonths, p_currency: requestedCurrency }),
  ]);
  const a = analytics.data as Analytics | null;
  const scope = analyticsCurrencyResult.safeParse(moneyResult.data);
  const scopedMonthly = a && scope.success ? scopeAnalyticsMonthly(a.monthly, scope.data.monthly) : null;
  if (analytics.error || moneyResult.error || !a || !scope.success || !scopedMonthly)
    return (
      <>
        <PageHeader title={tn("analytics")} />
        <ReportUnavailable message={c.unavailable} retry={c.retry} href={page} />
      </>
    );
  const { currency, currencies } = scope.data;
  const { data: drilldownData, error: drilldownError } = await supabase.rpc("platform_analytics_drilldown", {
    p_months: pMonths,
    p_currency: currency,
  });
  const breakdown = analyticsDrilldownResult.safeParse(drilldownError ? null : drilldownData);
  const canSeeDrilldownWorkspaces = canReadOrganizations && canPlatform(access, "billing.read");
  const month = (m: string) => reportMonthLabel(m, locale);
  const money = (value: number) => formatCurrency(value, currency, locale);
  const signals: Record<string, string> = {
    "In grace period": c.riskGrace,
    "Trial ending": c.riskTrial,
    "Overdue invoice": c.riskInvoice,
    "Low activity": c.riskActivity,
  };
  const monthly = scopedMonthly.map((m) => ({ ...m, month: month(m.month) }));
  const adoption = [...a.module_adoption].sort(
    (a, b) => b.active_organizations - a.active_organizations || a.name.localeCompare(b.name, locale),
  );
  const adoptionMax = adoption[0]?.active_organizations ?? 0;
  const sums = monthly.reduce(
    (sum, m) => ({
      collected: sum.collected + m.collected,
      invoiced: sum.invoiced + m.invoiced,
      newOrgs: sum.newOrgs + m.new_organizations,
      joined: sum.joined + m.users_joined,
    }),
    { collected: 0, invoiced: 0, newOrgs: 0, joined: 0 },
  );
  return (
    <div className={skin.dashboard}>
      <OptimusDashboardHero
        title={tn("analytics")}
        eyebrow={locale === "ar" ? "تحليلات المنصة" : "Platform analytics"}
        description={
          locale === "ar"
            ? "راجع نمو المنصة والإيرادات واعتماد الوحدات."
            : "Track platform growth, revenue, and module adoption."
        }
        icon={<BarChart3 />}
        badge={<Activity size={14} aria-hidden="true" />}
      />
      <section className={skin.group} aria-label={c.months}>
        <div className={skin.sectionLabel}>
          <h2>{c.months}</h2>
          {["organizations.read", "subscriptions.read", "billing.read"].every((permission) =>
            canPlatform(access, permission),
          ) ? (
            <Link href="/admin/customer-success" className={buttonClass("outline", "sm")}>
              {locale === "ar" ? "صحة العملاء ونجاحهم" : "Customer Health & Success"}
            </Link>
          ) : null}
          <Link href={"/admin/analytics/range?currency=" + currency} className={buttonClass("outline", "sm")}>
            {locale === "ar" ? "نطاق تاريخ مخصص" : "Custom date range"}
          </Link>
          <a
            href={"/api/admin/analytics.csv?" + analyticsReportQuery(pMonths, currency)}
            className={buttonClass("primary", "sm")}
          >
            <Download size={16} aria-hidden="true" /> {t("exportReport")}
          </a>
        </div>
        <div className={skin.metrics}>
          <OptimusMetricTile label={t("collected")} value={money(sums.collected)} icon={<DollarSign />} />
          <OptimusMetricTile label={t("invoiced")} value={money(sums.invoiced)} icon={<DollarSign />} tone="mint" />
          <OptimusMetricTile
            label={c.newOrgs}
            value={formatNumber(sums.newOrgs, locale)}
            icon={<Building2 />}
            tone="blue"
          />
          <OptimusMetricTile label={c.joined} value={formatNumber(sums.joined, locale)} icon={<Activity />} />
        </div>
      </section>
      <AnalyticsMonthComparison rows={scopedMonthly} currency={currency} locale={locale} />
      <div className="mb-4 flex flex-wrap items-center gap-2" aria-label={c.months} role="group">
        <span className="me-2 text-sm text-muted">{c.months}</span>
        {REPORT_MONTHS.map((n) => (
          <Link
            key={n}
            href={"/admin/analytics?" + analyticsReportQuery(n, currency)}
            aria-current={n === pMonths ? "true" : undefined}
            className={buttonClass(n === pMonths ? "primary" : "outline", "sm")}
          >
            {formatNumber(n, locale)}
          </Link>
        ))}
      </div>
      {currencies.length > 1 ? (
        <form method="get" className="mb-4 flex flex-wrap items-center gap-2">
          <input type="hidden" name="months" value={pMonths} />
          <label htmlFor="analytics-currency" className="text-sm font-medium">
            {currencyCopy.label}
          </label>
          <select
            id="analytics-currency"
            name="currency"
            defaultValue={currency}
            className="rounded-md border border-border bg-surface px-3 py-2 text-sm"
          >
            {currencies.map((code) => (
              <option key={code} value={code}>
                {code}
              </option>
            ))}
          </select>
          <button type="submit" className={buttonClass("outline", "sm")}>
            {currencyCopy.apply}
          </button>
        </form>
      ) : null}
      {requestedCurrency !== currency ? (
        <p className="mb-4 text-sm text-muted">{currencyCopy.fallback(currency)}</p>
      ) : null}
      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)]">
        <ChartCard title={t("revenueTrend")} description={currencyCopy.scope(currency)}>
          <AreaChartView
            data={monthly}
            xKey="month"
            areas={[
              { key: "collected", label: t("collected") },
              { key: "invoiced", label: t("invoiced") },
            ]}
            currency={currency}
          />
          <ReportData
            label={c.chartData}
            title={t("revenueTrend")}
            locale={locale}
            columns={[tc("date"), t("collected"), t("invoiced")]}
            rows={monthly.map((m) => [m.month, money(m.collected), money(m.invoiced)])}
            empty={tc("noData")}
          />
        </ChartCard>
        <ChartCard title={t("growth")} description={c.months}>
          <BarChartView
            data={monthly}
            xKey="month"
            bars={[
              { key: "new_organizations", label: c.newOrgs },
              { key: "users_joined", label: c.joined },
            ]}
          />
          <ReportData
            label={c.chartData}
            title={t("growth")}
            locale={locale}
            columns={[tc("date"), c.newOrgs, c.joined]}
            rows={monthly.map((m) => [m.month, m.new_organizations, m.users_joined])}
            empty={tc("noData")}
          />
        </ChartCard>
        <ChartCard
          title={t("moduleAdoption")}
          description={c.adoption}
          actions={<OptimusChartHelp name={t("moduleAdoption")} explanation={c.adoption} />}
        >
          {adoption.length ? (
            <ol className="grid gap-2.5 sm:grid-cols-2">
              {adoption.slice(0, 8).map((item) => (
                <li key={item.key} className="rounded-xl border border-border bg-surface-muted/45 px-3 py-2.5">
                  <div className="mb-2 flex items-start justify-between gap-2.5 text-sm">
                    <span className="flex min-w-0 items-start gap-2 font-medium">
                      <Boxes size={15} className="mt-0.5 shrink-0 text-primary" aria-hidden="true" />
                      {item.name}
                    </span>
                    <span
                      className="shrink-0 tabular-nums"
                      aria-label={t("totalOrgs") + ": " + formatNumber(item.active_organizations, locale)}
                    >
                      {formatNumber(item.active_organizations, locale)}
                    </span>
                  </div>
                  <div aria-hidden="true" className="h-1.5 overflow-hidden rounded-full bg-surface-muted">
                    <div
                      className="h-full rounded-full bg-linear-to-r from-[#b98224] to-[#f5cb64] rtl:bg-linear-to-l"
                      style={{ width: (adoptionMax > 0 ? (item.active_organizations / adoptionMax) * 100 : 0) + "%" }}
                    />
                  </div>
                </li>
              ))}
            </ol>
          ) : null}
          <ReportData
            label={c.chartData}
            title={t("moduleAdoption")}
            locale={locale}
            columns={[tc("name"), t("totalOrgs")]}
            rows={adoption.map((item) => [item.name, item.active_organizations])}
            empty={tc("noData")}
          />
        </ChartCard>
        <ChartCard title={`${t("renew")} / ${t("cancelSubscription")}`} description={c.months}>
          <BarChartView
            data={monthly}
            xKey="month"
            bars={[
              { key: "renewals", label: t("renew") },
              { key: "churn_events", label: t("cancelSubscription") },
            ]}
          />
          <ReportData
            label={c.chartData}
            locale={locale}
            columns={[tc("date"), t("renew"), t("cancelSubscription")]}
            rows={monthly.map((m) => [m.month, m.renewals, m.churn_events])}
            empty={tc("noData")}
          />
        </ChartCard>
      </div>
      <AnalyticsDrilldownView
        data={breakdown.success ? breakdown.data : null}
        locale={locale}
        currency={currency}
        canSeeWorkspace={canSeeDrilldownWorkspaces}
      />
      <div className="mt-4 grid gap-4 xl:grid-cols-2">
        <Card>
          <CardHeader title={t("engagement")} description={c.engagement} />
          <ul className="divide-y divide-border text-sm">
            {!a.engagement.length ? <li className="px-5 py-6 text-center text-muted">{tc("noData")}</li> : null}
            {a.engagement.slice(0, 15).map((e) => (
              <li key={e.id} className="flex justify-between px-5 py-2">
                {canReadOrganizations ? (
                  <Link href={`/admin/organizations/${e.id}`} className="hover:underline">
                    {e.name}
                  </Link>
                ) : (
                  <span>{e.name}</span>
                )}
                <span className="text-xs text-muted">
                  {c.activeMemberships}: {formatNumber(e.active_users, locale)} · {c.records}:{" "}
                  {formatNumber(e.records_30d, locale)}
                </span>
              </li>
            ))}
          </ul>
        </Card>
        <Card>
          <CardHeader title={t("churnRisk")} description={c.risks} />
          <ul className="divide-y divide-border text-sm">
            {a.churn_risk.length === 0 ? <li className="px-5 py-6 text-center text-muted">{tc("noData")}</li> : null}
            {a.churn_risk.map((c) => (
              <li key={c.id} className="flex justify-between px-5 py-2">
                {canReadOrganizations ? (
                  <Link href={`/admin/organizations/${c.id}`} className="hover:underline">
                    {c.name}
                  </Link>
                ) : (
                  <span>{c.name}</span>
                )}
                <span className="text-xs text-muted">
                  {signals[c.indicator] ?? analyticsDrilldownCopy(locale).unclassifiedRisk} ·{" "}
                  {formatDate(c.current_period_end, locale)}
                </span>
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </div>
  );
}
