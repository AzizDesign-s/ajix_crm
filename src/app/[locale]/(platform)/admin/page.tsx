import { getTranslations } from "next-intl/server";
import { AreaChartView, BarChartView } from "@/components/charts";
import { Card, CardHeader, ChartCard, StatCard } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { DateRangeFilter } from "@/components/shared/date-range-filter";
import { Link } from "@/i18n/navigation";
import { requirePlatform } from "@/lib/auth/platform";
import { rangeFromParams, type SearchParams } from "@/lib/list-params";
import { createClient } from "@/lib/supabase/server";
import { formatBytes, formatCurrency, formatDate, formatDateTime, formatNumber } from "@/lib/utils";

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
  recent_actions: { action: string; summary: string | null; created_at: string; organization_id: string | null }[];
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
  await requirePlatform("dashboard.read");
  const t = await getTranslations("admin");
  const tc = await getTranslations("common");
  const ts = await getTranslations("admin.subStatus");
  const range = rangeFromParams(await searchParams, 30);
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("platform_dashboard", {
    p_from: range.from.toISOString(),
    p_to: range.to.toISOString(),
  });
  if (error || !data) throw new Error("Platform dashboard failed to load");
  const d = data as Dash;
  const cur = "AED";
  const money = (n: number) => formatCurrency(n, cur, locale);
  const month = (m: string) => new Intl.DateTimeFormat(locale, { month: "short", year: "2-digit" }).format(new Date(m));

  return (
    <>
      <PageHeader title={t("dashboardTitle")} description={t("dashboardSubtitle")} actions={<DateRangeFilter />} />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label={t("totalOrgs")}
          value={formatNumber(d.organizations.total ?? 0, locale)}
          hint={`${t("activeOrgs")} ${d.organizations.active ?? 0} · ${t("trialOrgs")} ${d.organizations.trial ?? 0} · ${t("suspendedOrgs")} ${d.organizations.suspended ?? 0}`}
        />
        <StatCard
          label={t("activeUsers")}
          value={formatNumber(d.users.active ?? 0, locale)}
          hint={`${t("totalUsers")} ${d.users.total ?? 0}`}
        />
        <StatCard emphasis label={t("mrr")} value={money(d.revenue.mrr ?? 0)} hint={t("mrrHint")} />
        <StatCard label={t("collected")} value={money(d.revenue.collected_in_period ?? 0)} hint={t("collectedHint")} />
        <StatCard label={t("arr")} value={money(d.revenue.arr ?? 0)} />
        <StatCard label={t("invoiced")} value={money(d.revenue.invoiced_in_period ?? 0)} hint={t("invoicedHint")} />
        <StatCard label={t("outstanding")} value={money(d.revenue.outstanding ?? 0)} />
        <StatCard label={t("overdue")} value={money(d.revenue.overdue ?? 0)} />
      </div>
      <div className="mt-4 grid gap-4 xl:grid-cols-2">
        <ChartCard title={t("growth")} summary={tc("chartSummary")}>
          <AreaChartView
            data={d.growth.map((g) => ({ month: month(g.month), added: g.added }))}
            xKey="month"
            areas={[{ key: "added", label: t("totalOrgs") }]}
          />
        </ChartCard>
        <ChartCard title={t("subscriptionMix")} summary={tc("chartSummary")}>
          <BarChartView
            data={Object.entries(d.subscriptions).map(([k, v]) => ({ name: ts(k as "active"), count: v }))}
            xKey="name"
            bars={[{ key: "count", label: t("totalOrgs") }]}
          />
        </ChartCard>
      </div>
      <div className="mt-4 grid gap-4 xl:grid-cols-3">
        <Card>
          <CardHeader title={t("renewals")} />
          <ul className="divide-y divide-border">
            {d.renewals.length === 0 ? (
              <li className="px-5 py-6 text-center text-sm text-muted">{tc("noData")}</li>
            ) : null}
            {d.renewals.map((r) => (
              <li key={r.organization_id} className="flex justify-between gap-3 px-5 py-2.5 text-sm">
                <Link href={`/admin/organizations/${r.organization_id}`} className="truncate hover:underline">
                  {r.name}
                </Link>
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
                <Link href={String(href)} className="hover:underline">
                  {t(k as "failedJobs")}
                </Link>
                <span className={Number(v) > 0 && k !== "queuedJobs" ? "font-semibold text-danger" : "tabular"}>
                  {Number(v ?? 0)}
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
          <CardHeader title={t("platformActivity")} />
          <ul className="divide-y divide-border text-sm">
            {Object.entries(d.activity).map(([k, v]) => (
              <li key={k} className="flex justify-between px-5 py-2">
                <span className="text-muted">{k.replace(/_/g, " ")}</span>
                <span className="tabular">{formatNumber(v, locale)}</span>
              </li>
            ))}
          </ul>
          <CardHeader title={t("recentActions")} />
          <ul className="max-h-64 divide-y divide-border overflow-y-auto text-xs">
            {d.recent_actions.map((a, i) => (
              <li key={i} className="px-5 py-2">
                <span className="font-mono">{a.action}</span>
                {a.summary ? ` · ${a.summary}` : ""}
                <span className="block text-muted">{formatDateTime(a.created_at, locale)}</span>
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </>
  );
}
