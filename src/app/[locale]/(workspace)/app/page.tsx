import {
  AlertCircle,
  CalendarClock,
  CheckCircle2,
  CircleDollarSign,
  FileClock,
  Handshake,
  Magnet,
  Percent,
  TrendingUp,
  Trophy,
  UserCheck,
  XCircle,
} from "lucide-react";
import { getTranslations } from "next-intl/server";
import { AreaChartView, BarChartView } from "@/components/charts";
import { DateRangeFilter } from "@/components/shared/date-range-filter";
import { Avatar } from "@/components/ui/avatar";
import { buttonClass } from "@/components/ui/button";
import { Card, CardBody, CardHeader, ChartCard, StatCard } from "@/components/ui/card";
import { Alert, EmptyState, ErrorState } from "@/components/ui/feedback";
import { OptimusCommercialHeader as PageHeader } from "@/features/platform/optimus-commercial-ui";
import { dashboardPreviewCopy } from "@/features/platform/dashboard-preview-release-copy";
import { Link } from "@/i18n/navigation";
import { getAccessSummary } from "@/lib/auth/session";
import { getWorkspace } from "@/lib/auth/workspace";
import { rangeFromParams, type SearchParams } from "@/lib/list-params";
import { canWrite, hasModule } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { formatCompactCurrency, formatCurrency, formatDateTime, formatNumber, formatRelative } from "@/lib/utils";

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
  leaderboard: { owner_id: string; name: string; won_count: number; won_value: number }[];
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
  const summary = await getAccessSummary();
  const t = await getTranslations("dashboard");
  const tn = await getTranslations("nav");
  const ta = await getTranslations("activities.types");
  const { from, to } = rangeFromParams(await searchParams, 90);
  const supabase = await createClient();
  const [{ data, error }, preview] = await Promise.all([
    supabase.rpc("crm_dashboard", { p_org: ctx.organization.id, p_from: from.toISOString(), p_to: to.toISOString() }),
    supabase.rpc("workspace_dashboard_preview_enabled", { p_org: ctx.organization.id }),
  ]);
  const previewNotice =
    !preview.error && preview.data === true ? <Alert>{dashboardPreviewCopy(locale).preview}</Alert> : null;
  const d = data as Dashboard | null;
  const cur = ctx.organization.currency;
  const tz = ctx.organization.timezone;
  const firstName = (summary?.full_name ?? "").split(" ")[0] || "";

  const header = (
    <PageHeader
      area="analytics"
      title={firstName ? t("greeting", { name: firstName }) : t("title")}
      description={t("subtitle")}
      actions={<DateRangeFilter />}
      meta={<span className="text-xs text-muted">{t("scopeNote")}</span>}
    />
  );

  if (!d || error) {
    return (
      <>
        {header}
        {previewNotice}
        {error ? (
          <ErrorState title={locale === "ar" ? "تعذّر تحميل لوحة المعلومات" : "Could not load the dashboard"} />
        ) : (
          <EmptyState title={t("title")} body={t("scopeNote")} />
        )}
      </>
    );
  }

  const conversion =
    d.leads.cohort_size > 0 ? Math.round((d.leads.cohort_converted / d.leads.cohort_size) * 1000) / 10 : 0;
  const showLeads = hasModule(ctx, "leads");
  const showDeals = hasModule(ctx, "deals");
  const showQuotes = hasModule(ctx, "quotations");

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
  const activityHref = (a: Dashboard["activities"]["upcoming_list"][number]) =>
    a.deal_id
      ? `/app/deals/${a.deal_id}`
      : a.lead_id
        ? `/app/leads/${a.lead_id}`
        : a.contact_id
          ? `/app/contacts/${a.contact_id}`
          : "/app/activities";

  return (
    <>
      {header}

      {previewNotice}
      <section
        className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-4 sm:grid-cols-2 xl:grid-cols-4"
        aria-label={t("title")}
      >
        {showLeads ? (
          <>
            <StatCard
              label={t("totalLeads")}
              value={formatNumber(d.leads.total, locale)}
              icon={<Magnet />}
              href={`/${locale}/app/leads`}
            />
            <StatCard label={t("newLeads")} value={formatNumber(d.leads.new, locale)} icon={<TrendingUp />} />
            <StatCard
              label={t("qualifiedLeads")}
              value={formatNumber(d.leads.qualified, locale)}
              icon={<UserCheck />}
              tone="success"
            />
            <StatCard
              label={t("conversionRate")}
              value={`${formatNumber(conversion, locale)}%`}
              hint={t("conversionHint")}
              icon={<Percent />}
            />
          </>
        ) : null}
        {showDeals ? (
          <>
            <StatCard
              label={t("activeDeals")}
              value={formatNumber(d.deals.active, locale)}
              icon={<Handshake />}
              href={`/${locale}/app/deals/board`}
            />
            <StatCard
              label={t("pipelineValue")}
              emphasis
              value={formatCompactCurrency(d.deals.pipeline_value, cur, locale)}
              icon={<CircleDollarSign />}
            />
            <StatCard
              label={t("expectedRevenue")}
              value={formatCompactCurrency(d.deals.weighted_value, cur, locale)}
              hint={t("expectedHint")}
              icon={<TrendingUp />}
            />
            <StatCard
              label={t("wonValue")}
              value={formatCompactCurrency(d.deals.won_value, cur, locale)}
              hint={`${t("wonDeals")}: ${d.deals.won} · ${t("lostDeals")}: ${d.deals.lost}`}
              icon={<Trophy />}
              tone="success"
            />
          </>
        ) : null}
        {showQuotes ? (
          <>
            <StatCard
              label={t("pendingApproval")}
              value={formatNumber(d.quotations.pending_approval, locale)}
              icon={<FileClock />}
              tone="warning"
              href={`/${locale}/app/quotations?internal=pending_approval`}
            />
            <StatCard
              label={t("awaitingCustomer")}
              value={formatNumber(d.quotations.awaiting_customer, locale)}
              icon={<CheckCircle2 />}
              href={`/${locale}/app/quotations?customer=sent`}
            />
          </>
        ) : null}
        <StatCard
          label={t("upcomingActivities")}
          value={formatNumber(d.activities.upcoming, locale)}
          icon={<CalendarClock />}
          href={`/${locale}/app/activities`}
        />
        <StatCard
          label={t("overdueTasks")}
          value={formatNumber(d.activities.overdue, locale)}
          icon={d.activities.overdue ? <AlertCircle /> : <CheckCircle2 />}
          tone={d.activities.overdue ? "danger" : "success"}
          href={`/${locale}/app/activities?due=overdue`}
        />
      </section>

      <div className={showDeals ? "mt-6 grid min-w-0 grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-3" : "mt-6"}>
        {showDeals ? (
          <ChartCard
            className="min-w-0 lg:col-span-2"
            title={t("pipelineByStage")}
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
        ) : null}
        <Card>
          <CardHeader
            title={t("myAgenda")}
            actions={
              <Link href="/app/activities" className="text-xs text-primary hover:underline">
                {tn("activities")}
              </Link>
            }
          />
          <ul className="divide-y divide-border">
            {d.activities.upcoming_list.length === 0 ? (
              <li className="px-5 py-10 text-center text-sm text-muted">{t("nothingDue")}</li>
            ) : null}
            {d.activities.upcoming_list.map((a) => {
              const overdue = a.at && new Date(a.at) < new Date();
              return (
                <li key={a.id}>
                  <Link href={activityHref(a)} className="flex items-start gap-3 px-5 py-3 hover:bg-surface-muted/60">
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
          </ul>
        </Card>
      </div>

      <div
        className={
          showLeads
            ? "mt-4 grid min-w-0 grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-[repeat(auto-fit,minmax(min(100%,17rem),1fr))]"
            : "mt-4"
        }
      >
        {showLeads ? (
          <ChartCard
            title={t("leadsByStatus")}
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
        ) : null}
        {showLeads ? (
          <Card>
            <CardHeader title={t("leadSources")} />
            <div className="overflow-x-auto" tabIndex={0} role="region" aria-label={t("leadSources")}>
              <table className="w-full text-sm">
                <caption className="sr-only">{t("leadSources")}</caption>
                <thead className="text-xs text-muted">
                  <tr>
                    <th scope="col" className="px-5 py-2 text-start font-medium">
                      {tn("leads")}
                    </th>
                    <th scope="col" className="px-3 py-2 text-end font-medium">
                      #
                    </th>
                    <th scope="col" className="px-5 py-2 text-end font-medium">
                      %
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {d.lead_sources.slice(0, 7).map((s) => (
                    <tr key={s.name}>
                      <td className="px-5 py-2">{s.name}</td>
                      <td className="tabular px-3 py-2 text-end">{formatNumber(s.count, locale)}</td>
                      <td className="tabular px-5 py-2 text-end text-muted">
                        {s.count ? Math.round((s.converted / s.count) * 100) : 0}%
                      </td>
                    </tr>
                  ))}
                  {d.lead_sources.length === 0 ? (
                    <tr>
                      <td colSpan={3} className="px-5 py-8 text-center text-muted">
                        —
                      </td>
                    </tr>
                  ) : null}
                </tbody>
              </table>
            </div>
          </Card>
        ) : null}
        {showDeals ? (
          <Card>
            <CardHeader title={t("leaderboard")} />
            <ol className="divide-y divide-border">
              {d.leaderboard.length === 0 ? <li className="px-5 py-10 text-center text-sm text-muted">—</li> : null}
              {d.leaderboard.map((r, i) => (
                <li key={r.owner_id ?? i} className="flex items-center gap-3 px-5 py-2.5">
                  <span className="tabular w-4 text-xs font-semibold text-subtle">{i + 1}</span>
                  <Avatar name={r.name} size="sm" />
                  <span className="min-w-0 flex-1 truncate text-sm">{r.name}</span>
                  <span className="text-xs text-muted">{r.won_count}</span>
                  <span className="tabular text-sm font-medium">{formatCompactCurrency(r.won_value, cur, locale)}</span>
                </li>
              ))}
            </ol>
          </Card>
        ) : null}
      </div>

      <div className={showDeals ? "mt-4 grid min-w-0 grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-3" : "mt-4"}>
        {showDeals ? (
          <ChartCard
            className="min-w-0 lg:col-span-2"
            title={t("wonTrend")}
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
        ) : null}
        <Card>
          <CardHeader title={t("recentActivity")} />
          <ul className="divide-y divide-border">
            {d.recent.map((r) => (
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
          </ul>
        </Card>
      </div>

      {quick.length ? (
        <Card className="mt-4">
          <CardHeader title={t("quickActions")} />
          <CardBody className="flex flex-wrap gap-2">
            {quick.map((q) => (
              <Link key={q.href} href={q.href} className={buttonClass("outline", "sm")}>
                <q.icon />+ {q.label}
              </Link>
            ))}
            {d.deals.lost > 0 ? (
              <Link href="/app/reports?report=won_lost" className={buttonClass("ghost", "sm")}>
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
