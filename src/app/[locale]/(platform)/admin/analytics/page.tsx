import { getTranslations } from "next-intl/server";
import { AreaChartView, BarChartView } from "@/components/charts";
import { Card, CardHeader, ChartCard } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { Link } from "@/i18n/navigation";
import { requirePlatform } from "@/lib/auth/platform";
import { createClient } from "@/lib/supabase/server";
import { formatDate } from "@/lib/utils";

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

export default async function AnalyticsPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  await requirePlatform("analytics.read");
  const t = await getTranslations("admin");
  const tn = await getTranslations("nav");
  const tc = await getTranslations("common");
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("platform_analytics", { p_months: 12 });
  if (error || !data) throw new Error("Analytics failed to load");
  const a = data as Analytics;
  const month = (m: string) => new Intl.DateTimeFormat(locale, { month: "short", year: "2-digit" }).format(new Date(m));
  const monthly = a.monthly.map((m) => ({ ...m, month: month(m.month) }));
  return (
    <>
      <PageHeader
        title={tn("analytics")}
        actions={
          <a href="/api/admin/analytics.csv" className="text-sm text-primary hover:underline">
            {t("exportReport")}
          </a>
        }
      />
      <div className="grid gap-4 xl:grid-cols-2">
        <ChartCard title={t("revenueTrend")} description={t("collectedHint")} summary={tc("chartSummary")}>
          <AreaChartView
            data={monthly}
            xKey="month"
            areas={[
              { key: "collected", label: t("collected") },
              { key: "invoiced", label: t("invoiced") },
            ]}
            currency="AED"
          />
        </ChartCard>
        <ChartCard title={t("growth")} summary={tc("chartSummary")}>
          <BarChartView
            data={monthly}
            xKey="month"
            bars={[
              { key: "new_organizations", label: t("totalOrgs") },
              { key: "users_joined", label: t("activeUsers") },
            ]}
          />
        </ChartCard>
        <ChartCard title={t("moduleAdoption")} summary={tc("chartSummary")}>
          <BarChartView
            data={a.module_adoption}
            xKey="name"
            bars={[{ key: "active_organizations", label: t("activeOrgs") }]}
            horizontal
            height={420}
          />
        </ChartCard>
        <ChartCard title={`${t("renew")} / ${t("cancelSubscription")}`} summary={tc("chartSummary")}>
          <BarChartView
            data={monthly}
            xKey="month"
            bars={[
              { key: "renewals", label: t("renew") },
              { key: "churn_events", label: t("cancelSubscription") },
            ]}
          />
        </ChartCard>
      </div>
      <div className="mt-4 grid gap-4 xl:grid-cols-2">
        <Card>
          <CardHeader title={t("engagement")} />
          <ul className="divide-y divide-border text-sm">
            {a.engagement.slice(0, 15).map((e) => (
              <li key={e.id} className="flex justify-between px-5 py-2">
                <Link href={`/admin/organizations/${e.id}`} className="hover:underline">
                  {e.name}
                </Link>
                <span className="text-xs text-muted">
                  {e.active_users} users · {e.records_30d} records
                </span>
              </li>
            ))}
          </ul>
        </Card>
        <Card>
          <CardHeader title={t("churnRisk")} />
          <ul className="divide-y divide-border text-sm">
            {a.churn_risk.length === 0 ? <li className="px-5 py-6 text-center text-muted">{tc("noData")}</li> : null}
            {a.churn_risk.map((c) => (
              <li key={c.id} className="flex justify-between px-5 py-2">
                <Link href={`/admin/organizations/${c.id}`} className="hover:underline">
                  {c.name}
                </Link>
                <span className="text-xs text-muted">
                  {c.indicator} · {formatDate(c.current_period_end, locale)}
                </span>
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </>
  );
}
