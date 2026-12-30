import { getTranslations } from "next-intl/server";
import { AreaChartView, BarChartView } from "@/components/charts";
import { Banknote, Building2, CalendarRange, ChartNoAxesCombined, Users, WalletCards } from "lucide-react";
import { Card, CardHeader, ChartCard } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { OptimusChartHelp, OptimusMetricTile } from "@/features/platform/optimus-dashboard-ui";
import skin from "@/features/platform/optimus-dashboard.module.css";
import { DateRangeFilter } from "@/components/shared/date-range-filter";
import { ReportData, ReportUnavailable } from "@/features/platform/reporting-components";
import {
  DashboardCustomizeButton,
  DashboardLayoutPreferences,
  DashboardOptionalSection,
} from "@/features/platform/dashboard-customization";
import { DashboardActionCenter } from "@/features/platform/dashboard-action-center";
import { auditActionLabel } from "@/features/platform/audit-action-label";
import { reportingCopy } from "@/features/platform/reporting-copy";
import { reportMonthLabel } from "@/features/platform/reporting";
import { canPlatform } from "@/lib/permissions";
import { Link } from "@/i18n/navigation";
import { requirePlatform } from "@/lib/auth/platform";
import { rangeFromParams, type SearchParams } from "@/lib/list-params";
import { createClient } from "@/lib/supabase/server";
import { formatBytes, formatCurrency, formatDate, formatDateTime, formatNumber, cn } from "@/lib/utils";

type Dash = {
  organizations: Record<string, number>;
  users: Record<string, number>;
  subscriptions: Record<string, number>;
  packages: { name: string; count: number }[];
  revenue: Record<string, number>;
  renewals: { organization_id: string; name: string; current_period_end: string; status: string; price: number }[];
  growth: { month: string; added: number }[];
  storage: { used_bytes: number; top: { id: string; name: string; storage_used_bytes: number }[] };
  activity: Record<string, number>;
  health: Record<string, number>;
  recent_actions: {
    id: string;
    action: string;
    created_at: string;
    actor?: string | null;
    organization?: string | null;
    organization_id?: string | null;
  }[];
};

export async function generateMetadata() {
  const t = await getTranslations("admin");
  return { title: t("dashboardTitle") };
}

export default async function AdminDashboard({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<SearchParams>;
}) {
  const { locale } = await params;
  const access = await requirePlatform("dashboard.read");
  const c = reportingCopy(locale);
  const t = await getTranslations("admin");
  const tc = await getTranslations("common");
  const ts = await getTranslations("admin.subStatus");
  const tk = await getTranslations("charts");
  const range = rangeFromParams(await searchParams, 30);
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("platform_dashboard", {
    p_from: range.from.toISOString(),
    p_to: range.to.toISOString(),
  });
  if (error || !data)
    return (
      <div className={skin.dashboard}>
        <PageHeader title={t("dashboardTitle")} />
        <ReportUnavailable message={c.unavailable} retry={c.retry} href={"/admin?range=" + range.days} />
      </div>
    );
  const d = data as Dash;
  const cur = "AED";
  const money = (n: number) => formatCurrency(n, cur, locale);
  const month = (m: string) => reportMonthLabel(m, locale);
  const mix = Object.entries(d.subscriptions)
    .map(([k, count]) => ({ name: ts(k as "active"), count }))
    .filter((x) => x.count > 0);

  const ar = locale === "ar";
  const copy = ar
    ? {
        chartHeading: "\u0646\u0634\u0627\u0637 \u0627\u0644\u0645\u0646\u0635\u0629",
        metrics: "\u0627\u0644\u0645\u0624\u0634\u0631\u0627\u062a \u0627\u0644\u0631\u0626\u064a\u0633\u064a\u0629",
      }
    : { chartHeading: "Platform activity", metrics: "Key metrics" };
  const growthHelp = ar
    ? "\u0639\u062f\u062f \u0627\u0644\u0645\u0624\u0633\u0633\u0627\u062a \u0627\u0644\u062c\u062f\u064a\u062f\u0629 \u0643\u0644 \u0634\u0647\u0631 \u062e\u0644\u0627\u0644 \u0622\u062e\u0631 12 \u0634\u0647\u0631\u064b\u0627. \u0644\u0627 \u064a\u0639\u0631\u0636 \u0625\u062c\u0645\u0627\u0644\u064a \u0627\u0644\u0645\u0624\u0633\u0633\u0627\u062a."
    : "New organizations created each month over the last 12 calendar months. This is not a running total.";
  const subscriptionsHelp = ar
    ? "\u0639\u062f\u062f \u0627\u0644\u0627\u0634\u062a\u0631\u0627\u0643\u0627\u062a \u0627\u0644\u062d\u0627\u0644\u064a\u0629 \u062d\u0633\u0628 \u0627\u0644\u062d\u0627\u0644\u0629. \u0644\u0627 \u062a\u0634\u0645\u0644 \u0627\u0644\u0627\u0634\u062a\u0631\u0627\u0643\u0627\u062a \u0627\u0644\u0645\u0644\u063a\u0627\u0629 \u0623\u0648 \u0627\u0644\u0645\u0646\u062a\u0647\u064a\u0629."
    : "Current subscriptions grouped by status. Ended or cancelled subscriptions are excluded; the date filter does not change this snapshot.";
  const activityLabels: Record<string, string> = ar
    ? { leads_created: "عملاء محتملون جدد", deals_created: "صفقات جديدة", quotations_created: "عروض أسعار جديدة" }
    : { leads_created: "New leads", deals_created: "New deals", quotations_created: "New quotations" };
  const allActivity = ar
    ? "\u0639\u0631\u0636 \u0633\u062c\u0644 \u0627\u0644\u062a\u062f\u0642\u064a\u0642"
    : "Open the audit log";
  return (
    <DashboardLayoutPreferences account={access.userId}>
      <div className={skin.dashboard}>
        <PageHeader
          title={t("dashboardTitle")}
          description={t("dashboardSubtitle")}
          actions={<DashboardCustomizeButton locale={locale} />}
          hero
          className="mb-0"
        />
        <section aria-label={copy.metrics} className={skin.group}>
          <div className={skin.sectionLabel}>
            <h2>{c.today}</h2>
            <span>{c.aed}</span>
          </div>
          <div className={skin.metrics}>
            <OptimusMetricTile
              label={t("totalOrgs")}
              value={formatNumber(d.organizations.total ?? 0, locale)}
              icon={<Building2 />}
              detail={{
                explanation: growthHelp,
                points: d.growth.map((g) => ({ label: month(g.month), value: g.added })),
                measure: c.newOrgs,
                shape: "trend",
                href: canPlatform(access, "organizations.read") ? `/${locale}/admin/organizations` : undefined,
              }}
              note={
                t("activeOrgs") +
                " " +
                formatNumber(d.organizations.paying ?? d.organizations.active ?? 0, locale) +
                " · " +
                t("trialOrgs") +
                " " +
                formatNumber(d.organizations.on_trial ?? d.organizations.trial ?? 0, locale) +
                (d.organizations.paying === undefined
                  ? ""
                  : " · " +
                    t("noAccessOrgs") +
                    " " +
                    formatNumber(
                      Math.max(
                        0,
                        (d.organizations.total ?? 0) - d.organizations.paying - (d.organizations.on_trial ?? 0),
                      ),
                      locale,
                    ))
              }
            />
            <OptimusMetricTile
              label={c.activeMemberships}
              value={formatNumber(d.users.active ?? 0, locale)}
              note={c.totalMemberships + " " + formatNumber(d.users.total ?? 0, locale)}
              icon={<Users />}
              color="progress"
              detail={{
                points: [
                  { label: tk("active"), value: d.users.active ?? 0 },
                  { label: tk("notActive"), value: Math.max(0, (d.users.total ?? 0) - (d.users.active ?? 0)) },
                ],
                measure: c.totalMemberships,
                shape: "parts",
              }}
            />
            <OptimusMetricTile
              label={t("mrr")}
              value={money(d.revenue.mrr ?? 0)}
              note={t("mrrHint")}
              icon={<WalletCards />}
              color="money"
              detail={{
                explanation: subscriptionsHelp,
                points: mix.map((item) => ({ label: item.name, value: item.count })),
                measure: c.currentSubscriptions,
                shape: "parts",
                href: canPlatform(access, "subscriptions.read") ? `/${locale}/admin/subscriptions` : undefined,
              }}
            />
            <OptimusMetricTile
              label={t("arr")}
              value={money(d.revenue.arr ?? 0)}
              icon={<ChartNoAxesCombined />}
              color="documents"
            />
          </div>
        </section>
        <DashboardOptionalSection id="charts">
          <section aria-label={copy.chartHeading} className={skin.charts}>
            <ChartCard
              title={t("growth")}
              description={c.growthWindow}
              actions={<OptimusChartHelp name={t("growth")} explanation={growthHelp} />}
              className={skin.chartMain}
            >
              <AreaChartView
                data={d.growth.map((g) => ({ month: month(g.month), added: g.added }))}
                xKey="month"
                wholeNumbers
                subtleHover
                areas={[{ key: "added", label: c.newOrgs }]}
              />
              <ReportData
                label={c.chartData}
                title={t("growth")}
                locale={locale}
                columns={[tc("date"), c.newOrgs]}
                rows={d.growth.map((g) => [month(g.month), g.added])}
                empty={tc("noData")}
              />
            </ChartCard>
            <ChartCard
              title={c.currentSubscriptions}
              actions={<OptimusChartHelp name={c.currentSubscriptions} explanation={subscriptionsHelp} />}
              className={skin.chartSide}
            >
              {mix.length ? (
                <BarChartView
                  data={mix}
                  xKey="name"
                  wholeNumbers
                  subtleHover
                  bars={[{ key: "count", label: c.counts }]}
                />
              ) : null}
              <ReportData
                label={c.chartData}
                title={c.currentSubscriptions}
                locale={locale}
                columns={[tc("status"), c.counts]}
                rows={mix.map((item) => [item.name, item.count])}
                empty={tc("noData")}
              />
            </ChartCard>
          </section>
        </DashboardOptionalSection>
        <DashboardOptionalSection id="period">
          <section aria-label={c.selected} className={skin.group}>
            <div className={skin.sectionLabel}>
              <h2>{c.selected}</h2>
              <DateRangeFilter defaultRange={String(range.days)} />
            </div>
            <div className={skin.detailMetrics}>
              <OptimusMetricTile
                label={c.newOrgs}
                value={formatNumber(d.organizations.new_in_period ?? 0, locale)}
                icon={<Building2 />}
              />
              <OptimusMetricTile
                label={t("collected")}
                value={money(d.revenue.collected_in_period ?? 0)}
                note={t("collectedHint")}
                icon={<Banknote />}
                color="money"
              />
              <OptimusMetricTile
                label={t("invoiced")}
                value={money(d.revenue.invoiced_in_period ?? 0)}
                note={t("invoicedHint")}
                icon={<CalendarRange />}
                color="documents"
              />
            </div>
            <dl aria-label={c.today} className="flex flex-wrap gap-x-8 gap-y-2 text-sm">
              <div className="flex items-baseline gap-2">
                <dt className="text-muted">{t("outstanding")}</dt>
                <dd className="tabular font-semibold">{money(d.revenue.outstanding ?? 0)}</dd>
              </div>
              <div className="flex items-baseline gap-2">
                <dt className="text-muted">{t("overdue")}</dt>
                <dd className={cn("tabular font-semibold", Number(d.revenue.overdue) > 0 && "text-danger")}>
                  {money(d.revenue.overdue ?? 0)}
                </dd>
              </div>
            </dl>
          </section>
        </DashboardOptionalSection>
        <DashboardOptionalSection id="actions">
          <DashboardActionCenter access={access} data={d} locale={locale} />
        </DashboardOptionalSection>
        <DashboardOptionalSection id="details">
          <div className={skin.lower}>
            <Card>
              <CardHeader title={t("renewals")} description={c.nextRenewals} />
              <ul className="divide-y divide-border">
                {d.renewals.length === 0 ? (
                  <li className="px-5 py-6 text-center text-sm text-muted">{tc("noData")}</li>
                ) : null}
                {d.renewals.map((r) => (
                  <li key={r.organization_id} className="flex justify-between gap-3 px-5 py-2.5 text-sm">
                    {canPlatform(access, "organizations.read") ? (
                      <Link href={"/admin/organizations/" + r.organization_id} className="truncate hover:underline">
                        {r.name}
                      </Link>
                    ) : (
                      <span className="truncate">{r.name}</span>
                    )}
                    <span className="text-xs text-muted">{formatDate(r.current_period_end, locale)}</span>
                  </li>
                ))}
              </ul>
            </Card>
            <Card>
              <CardHeader title={t("health")} />
              <ul className="divide-y divide-border text-sm">
                {[
                  ["failedJobs", d.health.failed_jobs, "/admin/integrations?tab=jobs"],
                  ["queuedJobs", d.health.queued_jobs, "/admin/integrations?tab=jobs"],
                  ["failedWebhooks", d.health.failed_webhooks_24h, "/admin/integrations"],
                  ["openTickets", d.health.open_tickets, "/admin/support"],
                ].map(([k, v, href]) => (
                  <li key={String(k)} className="flex justify-between px-5 py-2.5">
                    {canPlatform(access, k === "openTickets" ? "support.read" : "integrations.read") ? (
                      <Link href={String(href)} className="hover:underline">
                        {k === "failedWebhooks" ? c.failedWebhooks : t(k as "failedJobs")}
                      </Link>
                    ) : (
                      <span>{k === "failedWebhooks" ? c.failedWebhooks : t(k as "failedJobs")}</span>
                    )}
                    <span className={Number(v) > 0 && k !== "queuedJobs" ? "font-semibold text-danger" : "tabular"}>
                      {formatNumber(Number(v ?? 0), locale)}
                    </span>
                  </li>
                ))}
              </ul>
              <CardHeader title={t("storage")} description={formatBytes(d.storage.used_bytes)} />
              <ul className="divide-y divide-border text-sm">
                {d.storage.top.map((o) => (
                  <li key={o.id} className="flex justify-between px-5 py-2">
                    <span className="truncate">{o.name}</span>
                    <span className="text-xs text-muted">{formatBytes(o.storage_used_bytes)}</span>
                  </li>
                ))}
              </ul>
            </Card>
            <Card>
              <CardHeader title={t("platformActivity")} description={c.selected} />
              <ul className="divide-y divide-border text-sm">
                {Object.entries(d.activity).map(([k, v]) => (
                  <li key={k} className="flex justify-between px-5 py-2">
                    <span className="text-muted">{activityLabels[k] ?? k.replaceAll("_", " ")}</span>
                    <span className="tabular">{formatNumber(v, locale)}</span>
                  </li>
                ))}
              </ul>
              {canPlatform(access, "audit.read") ? (
                <>
                  <CardHeader
                    title={t("recentActions")}
                    actions={
                      <Link href="/admin/audit" className="text-13 font-medium text-primary hover:underline">
                        {allActivity}
                      </Link>
                    }
                  />
                  <ul className="divide-y divide-border text-sm">
                    {!d.recent_actions.length ? (
                      <li className="px-5 py-6 text-center text-muted">{tc("noData")}</li>
                    ) : null}
                    {d.recent_actions.slice(0, 5).map((a) => (
                      <li key={a.id} className="px-5 py-2">
                        <span className="font-medium [overflow-wrap:anywhere]">
                          {auditActionLabel(a.action, locale) ?? a.action}
                        </span>
                        {a.organization ? (
                          <span className="block text-13">
                            {a.organization_id && canPlatform(access, "organizations.read") ? (
                              <Link
                                href={"/admin/organizations/" + a.organization_id}
                                className="text-primary hover:underline"
                              >
                                <bdi>{a.organization}</bdi>
                              </Link>
                            ) : (
                              <bdi>{a.organization}</bdi>
                            )}
                          </span>
                        ) : null}
                        <span className="block text-13 text-muted">
                          <bdi>{a.actor ?? (ar ? "النظام" : "System")}</bdi> · {formatDateTime(a.created_at, locale)}
                        </span>
                      </li>
                    ))}
                  </ul>
                </>
              ) : null}
            </Card>
          </div>
        </DashboardOptionalSection>
      </div>
    </DashboardLayoutPreferences>
  );
}
