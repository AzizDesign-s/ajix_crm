import { AnalyticsExplorer } from "@/features/platform/analytics-explorer";
import { PageHeader } from "@/components/ui/page-header";
import { Activity, Building2, ChevronDown, DollarSign, Download, ReceiptText } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { BarChartView } from "@/components/charts";
import { Card, CardHeader, ChartCard } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/feedback";
import { FormField } from "@/components/ui/form-field";
import { SegmentedGroup, SegmentLink } from "@/components/ui/segmented";
import { Select } from "@/components/ui/select";
import { DropdownMenu, Tabs } from "@/components/ui/overlay";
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
import { OptimusChartHelp } from "@/features/platform/optimus-dashboard-ui";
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
  const tx = await getTranslations("analyticsExplorer");
  const c = reportingCopy(locale);
  const query = await searchParams;
  const pMonths = reportMonths(first(query.months));
  const requestedCurrency = requestedAnalyticsCurrency(first(query.currency));
  const page = "/admin/analytics?" + analyticsReportQuery(pMonths, requestedCurrency);
  const currencyCopy = analyticsCurrencyCopy(locale);
  const supabase = await createClient();
  const [moduleNames, analytics, usage, moneyResult] = await Promise.all([
    supabase.from("modules").select("key,name_ar"),
    supabase.rpc("platform_analytics", { p_months: pMonths }),
    supabase.rpc("platform_module_usage"),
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
  const arabicNames = new Map(locale === "ar" ? moduleNames.data?.map((m) => [m.key, m.name_ar]) : []);
  const adoption = a.module_adoption
    .map((m) => ({ ...m, name: arabicNames.get(m.key) || m.name }))
    .sort((a, b) => b.active_organizations - a.active_organizations || a.name.localeCompare(b.name, locale));
  const used = usage.error ? null : (usage.data as Record<string, { customers: number; records: number }> | null);
  // With real use available, show who works in each module, not who merely has it switched on.
  const modules = (used ? adoption.filter((item) => used[item.key]) : adoption)
    .map((item) => ({ ...item, users: used?.[item.key]?.customers ?? item.active_organizations }))
    .sort((a, b) => b.users - a.users || a.name.localeCompare(b.name, locale));
  const adoptionMax = Math.max(1, ...modules.map((item) => (used ? item.active_organizations : item.users)));
  const ar = locale === "ar";
  const periodLabel = (n: number) => {
    const number = formatNumber(n, locale);
    return ar ? "آخر " + number + (n <= 10 ? " أشهر" : " شهرًا") : "Last " + number + " months";
  };
  const firstMonth = monthly[0]?.month;
  const lastMonth = monthly.at(-1)?.month;
  const periodCaption =
    firstMonth && lastMonth && firstMonth !== lastMonth ? firstMonth + " – " + lastMonth : periodLabel(pMonths);

  return (
    <div className={skin.dashboard}>
      <PageHeader
        title={tn("analytics")}
        description={
          ar
            ? "تابع الإيرادات ونمو المؤسسات واستخدام الوحدات."
            : "Track revenue, organization growth, and module adoption."
        }
        actions={
          <DropdownMenu
            trigger={
              <Button variant="outline" size="lg">
                {ar ? "التقارير" : "Reports"} <ChevronDown aria-hidden="true" />
              </Button>
            }
            items={[
              {
                label: ar ? "تقرير بنطاق زمني مخصص" : "Custom date-range report",
                href: `/${locale}/admin/analytics/range?currency=${currency}`,
              },
              {
                label: t("exportReport"),
                href: "/api/admin/analytics.csv?" + analyticsReportQuery(pMonths, currency),
                icon: <Download size={16} aria-hidden="true" />,
              },
              ...(["organizations.read", "subscriptions.read", "billing.read"].every((permission) =>
                canPlatform(access, permission),
              )
                ? [
                    {
                      label: ar ? "صحة العملاء ونجاحهم" : "Customer Health & Success",
                      href: `/${locale}/admin/customer-success`,
                    },
                  ]
                : []),
            ]}
          />
        }
      />
      <Card className="min-w-0 p-4 sm:p-5">
        <div className="flex min-w-0 flex-wrap items-end gap-x-6 gap-y-4">
          <div className="min-w-0">
            <p className="mb-1.5 text-sm font-medium" aria-hidden>
              {ar ? "فترة التقرير" : "Reporting period"}
            </p>
            <SegmentedGroup label={ar ? "فترة التقرير" : "Reporting period"}>
              {REPORT_MONTHS.map((n) => (
                <SegmentLink
                  key={n}
                  href={"/admin/analytics?months=" + n + "&currency=" + currency}
                  active={n === pMonths}
                  scroll={false}
                >
                  {periodLabel(n)}
                </SegmentLink>
              ))}
            </SegmentedGroup>
          </div>
          {currencies.length > 1 ? (
            <form method="get" className="flex min-w-0 items-end gap-2" aria-describedby="analytics-period-note">
              <input type="hidden" name="months" value={pMonths} />
              <FormField label={currencyCopy.label} className="min-w-28">
                <Select
                  name="currency"
                  defaultValue={currency}
                  options={currencies.map((code) => ({ value: code, label: code }))}
                />
              </FormField>
              <Button type="submit" variant="outline" size="lg">
                {ar ? "تطبيق" : "Apply"}
              </Button>
            </form>
          ) : null}
        </div>
        <p id="analytics-period-note" className="mt-3 text-sm leading-relaxed text-muted">
          {ar
            ? "يشمل الإجمالي والرسوم الشهر الحالي حتى اليوم. المقارنة أدناه تعرض شهرين مكتملين فقط."
            : "Totals and trends include the current month to date. The comparison below uses completed months only."}
        </p>
        {requestedCurrency !== currency ? (
          <p className="mt-2 text-sm text-muted">{currencyCopy.fallback(currency)}</p>
        ) : null}
      </Card>
      <AnalyticsExplorer
        metrics={[
          {
            key: "collected",
            label: t("collected"),
            explanation: tx("collectedHelp", { currency }),
            color: 0,
            money: true,
            icon: <DollarSign />,
          },
          {
            key: "invoiced",
            label: t("invoiced"),
            explanation: tx("invoicedHelp", { currency }),
            color: 3,
            money: true,
            icon: <ReceiptText />,
          },
          {
            key: "new_organizations",
            label: c.newOrgs,
            explanation: tx("newOrgsHelp"),
            color: 1,
            icon: <Building2 />,
          },
          { key: "users_joined", label: c.joined, explanation: tx("joinedHelp"), color: 2, icon: <Activity /> },
        ]}
        rows={monthly.map((m, i) => ({ ...m, key: scopedMonthly[i]!.month.slice(0, 7) }))}
        currency={currency}
        currentMonth={new Date().toISOString().slice(0, 7)}
      />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-13 text-muted">{periodCaption}</p>
        <ReportData
          label={c.chartData}
          title={tn("analytics")}
          locale={locale}
          columns={[tc("date"), t("collected"), t("invoiced"), c.newOrgs, c.joined]}
          rows={monthly.map((m) => [
            m.month,
            money(m.collected),
            money(m.invoiced),
            m.new_organizations,
            m.users_joined,
          ])}
          empty={tc("noData")}
        />
      </div>
      <div className="grid min-w-0 grid-cols-1 gap-5 xl:grid-cols-2">
        <ChartCard
          title={t("moduleAdoption")}
          description={used ? tx("realUse") : c.adoption}
          actions={<OptimusChartHelp name={t("moduleAdoption")} explanation={used ? tx("realUseHelp") : c.adoption} />}
        >
          {modules.length ? (
            <ol className="grid gap-3">
              {modules.slice(0, 10).map((item) => (
                <li key={item.key} className="grid gap-1.5">
                  <div className="flex items-baseline justify-between gap-3 text-sm">
                    <span className="min-w-0 font-medium">{item.name}</span>
                    <span className="shrink-0 text-muted tabular-nums">
                      {used
                        ? tx("usedOf", { used: item.users, total: item.active_organizations })
                        : tx("usedBy", { count: item.users })}
                    </span>
                  </div>
                  <div aria-hidden="true" className="h-2 overflow-hidden rounded-full bg-surface-muted">
                    <div
                      className="h-full rounded-full bg-chart-3"
                      style={{ width: Math.min(100, (item.users / adoptionMax) * 100) + "%" }}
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
            columns={
              used ? [tc("name"), tx("usingNow"), tx("recordsAdded"), tx("switchedOn")] : [tc("name"), t("totalOrgs")]
            }
            rows={modules.map((item) =>
              used
                ? [item.name, item.users, used[item.key]?.records ?? 0, item.active_organizations]
                : [item.name, item.users],
            )}
            empty={tc("noData")}
          />
        </ChartCard>
        <ChartCard title={tx("stayOrLeave")} description={tx("stayOrLeaveHelp")}>
          {monthly.some((m) => m.renewals > 0 || m.churn_events > 0) ? (
            <>
              <BarChartView
                data={monthly}
                xKey="month"
                wholeNumbers
                color={2}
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
            </>
          ) : (
            <EmptyState title={tx("stayOrLeaveNone")} body={tx("stayOrLeaveNoneBody")} />
          )}
        </ChartCard>
      </div>
      <section aria-label={tx("more")}>
        <h2 className="mb-2 text-base font-semibold">{tx("more")}</h2>
        <Tabs
          tabs={[
            {
              value: "customers",
              label: tx("customers"),
              content: (
                <div className="grid min-w-0 grid-cols-1 gap-5 xl:grid-cols-2">
                  <Card>
                    <CardHeader title={t("engagement")} description={c.engagement} />
                    <ul className="divide-y divide-border text-sm">
                      {!a.engagement.length ? (
                        <li className="px-5 py-6 text-center text-muted">{tc("noData")}</li>
                      ) : null}
                      {a.engagement.slice(0, 15).map((e) => (
                        <li key={e.id} className="flex flex-wrap justify-between gap-x-4 gap-y-1 px-5 py-3">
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
                      {a.churn_risk.length === 0 ? (
                        <li className="px-5 py-6 text-center text-muted">{tc("noData")}</li>
                      ) : null}
                      {a.churn_risk.map((c) => (
                        <li key={c.id} className="flex flex-wrap justify-between gap-x-4 gap-y-1 px-5 py-3">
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
              ),
            },
            {
              value: "money",
              label: tx("moneyDetails"),
              content: (
                <div className="grid min-w-0 gap-5">
                  <AnalyticsMonthComparison rows={scopedMonthly} currency={currency} locale={locale} />
                  <AnalyticsDrilldownView
                    data={breakdown.success ? breakdown.data : null}
                    locale={locale}
                    currency={currency}
                    canSeeWorkspace={canSeeDrilldownWorkspaces}
                  />
                </div>
              ),
            },
          ]}
        />
      </section>
    </div>
  );
}
