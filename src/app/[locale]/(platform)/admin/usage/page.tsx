import { WorkspaceUsageHistory } from "@/features/platform/workspace-usage-history";
import { usageWorkspaceId } from "@/features/platform/workspace-usage-history-model";
import { UsageExport } from "@/features/platform/usage-export";
import { getLocale, getTranslations } from "next-intl/server";
import { Badge, type Tone } from "@/components/ui/badge";
import { AdminListPagination, AdminListToolbar, AdminRowAction } from "@/components/platform/admin-list-controls";
import { OptimusTable } from "@/components/platform/optimus-table";
import { organizationOptimusCopy } from "@/features/platform/organization-optimus-copy";
import { buttonClass } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { EmptyState, ErrorState } from "@/components/ui/feedback";
import { PageHeader } from "@/components/ui/page-header";
import {
  quotaProgress,
  usageHistory,
  usageListParams,
  usageReport,
  usageStates,
  type UsageState,
} from "@/features/platform/platform-usage";
import { platformUsageCopy } from "@/features/platform/platform-usage-copy";
import { Link } from "@/i18n/navigation";
import { requirePlatform } from "@/lib/auth/platform";
import { buildQueryString, type SearchParams } from "@/lib/list-params";
import { createClient } from "@/lib/supabase/server";
import { formatBytes } from "@/lib/utils";

const path = "/admin/usage";
const tones: Record<UsageState, Tone> = {
  within: "green",
  near: "amber",
  full: "red",
  inactive: "slate",
  unknown: "slate",
  unlimited: "blue",
};

export async function generateMetadata() {
  return { title: platformUsageCopy(await getLocale()).title };
}

function QuotaValue({
  used,
  max,
  label,
  format,
  percent,
  fallback,
}: {
  used: number;
  max: number | null;
  label: string;
  format: (value: number) => string;
  percent: Intl.NumberFormat;
  fallback: string;
}) {
  const progress = quotaProgress(used, max);
  return (
    <div className="min-w-28 space-y-1 tabular-nums">
      <div>
        {format(used)}
        {max === null ? null : <span className="text-muted"> / {format(max)}</span>}
      </div>
      {progress && max !== null ? (
        <div className="flex items-center gap-2 text-xs text-muted">
          <meter
            className="h-2 w-14"
            min={0}
            max={max}
            value={progress.meterValue}
            aria-label={label}
            aria-valuetext={percent.format(progress.ratio)}
          />
          <span aria-hidden="true">{percent.format(progress.ratio)}</span>
        </div>
      ) : (
        <div className="text-xs text-muted">{fallback}</div>
      )}
    </div>
  );
}

export default async function UsagePage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<SearchParams>;
}) {
  await requirePlatform("organizations.read");
  await requirePlatform("subscriptions.read");
  const { locale } = await params;
  const [sp, tn, tc, ta] = await Promise.all([
    searchParams,
    getTranslations("nav"),
    getTranslations("common"),
    getTranslations("admin"),
  ]);
  const c = platformUsageCopy(locale);
  const lp = usageListParams(sp);
  const historyWorkspace = usageWorkspaceId.safeParse(sp.workspace);
  const client = await createClient();
  const [{ data, error }, historyResult] = await Promise.all([
    client.rpc("platform_usage_limits", {
      p_search: lp.q,
      p_status: lp.status ?? null,
      p_offset: lp.from,
      p_limit: lp.pageSize,
    }),
    client.rpc("platform_usage_history"),
  ]);
  const report = usageReport.safeParse(data);
  const history = usageHistory.safeParse(historyResult.data);
  const utcDate = new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeZone: "UTC" });
  const number = new Intl.NumberFormat(locale);
  const percent = new Intl.NumberFormat(locale, { style: "percent", maximumFractionDigits: 1 });
  const date = new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" });
  const ui = organizationOptimusCopy(locale);
  const toolbar = (
    <AdminListToolbar
      filters={[
        {
          key: "status",
          label: c.quotaStatus,
          options: usageStates.map((status) => ({ value: status, label: c.states[status] })),
        },
      ]}
      searchPlaceholder={locale === "ar" ? "ابحث عن مساحة عمل…" : "Search workspaces…"}
    />
  );
  const labels = { columns: ui.customize, reset: ui.reset, empty: c.empty };
  const columns = [
    { key: "workspace", label: c.workspace, required: true, className: "min-w-44" },
    { key: "subscription", label: c.currentPlan },
    { key: "seats", label: c.seats },
    { key: "storage", label: c.storage },
    { key: "status", label: c.quotaStatus },
    { key: "action", label: ui.action },
  ];
  return (
    <>
      <PageHeader
        title={c.title}
        description={c.intro}
        breadcrumbs={[{ label: tn("organizations"), href: "/admin/organizations" }, { label: c.title }]}
      />
      {error || !report.success ? (
        <Card>
          <CardHeader title={c.failure} />
          <div className="px-4 py-3">{toolbar}</div>
          <ErrorState
            title={c.failure}
            action={
              <Link href={path + buildQueryString(sp, {})} className={buttonClass("outline")}>
                {c.retry}
              </Link>
            }
          />
        </Card>
      ) : (
        <OptimusTable
          id="usage-limits"
          columns={columns}
          labels={{ ...labels, empty: report.data.total ? c.outOfPage : c.empty }}
          toolbar={
            <div className="flex flex-wrap items-center gap-2">
              <div className="min-w-0 flex-1">{toolbar}</div>
              {report.data.rows.length > 0 ? (
                <UsageExport
                  label={locale === "ar" ? "تصدير الصفحة الحالية (CSV)" : "Export current page (CSV)"}
                  rows={[
                    [
                      c.workspace,
                      tc("status"),
                      c.currentPlan,
                      c.seats,
                      locale === "ar" ? "حد المقاعد" : "Seat limit",
                      locale === "ar" ? "التخزين المستخدم (بايت)" : "Storage used (bytes)",
                      locale === "ar" ? "حد التخزين (بايت)" : "Storage limit (bytes)",
                      c.quotaStatus,
                      c.timing + " (UTC)",
                    ],
                    ...report.data.rows.map((row) => [
                      row.name,
                      ta("orgStatus." + row.workspace_status),
                      row.subscription_status ? ta("subStatus." + row.subscription_status) : c.noPlan,
                      row.active_seats,
                      row.seat_limit,
                      row.storage_used_bytes,
                      row.storage_limit_bytes,
                      c.states[row.usage_status],
                      report.data.measured_at,
                    ]),
                  ]}
                />
              ) : null}
            </div>
          }
          rows={report.data.rows.map((row) => ({
            key: row.id,
            cells: {
              workspace: (
                <>
                  <Link href={"/admin/organizations/" + row.id} className="font-semibold hover:underline">
                    {row.name}
                  </Link>
                  <Link
                    href={path + buildQueryString(sp, { workspace: row.id }) + "#workspace-history"}
                    className="block text-xs text-primary hover:underline"
                  >
                    {locale === "ar" ? "سجل مساحة العمل" : "Workspace history"}
                  </Link>
                  <div className="text-xs font-normal text-muted">
                    <bdi>{row.slug}</bdi> · {ta("orgStatus." + row.workspace_status)}
                  </div>
                </>
              ),
              subscription: row.subscription_status === null ? c.noPlan : ta("subStatus." + row.subscription_status),
              seats: (
                <QuotaValue
                  used={row.active_seats}
                  max={row.seat_limit}
                  label={c.seats}
                  format={(value) => number.format(value)}
                  percent={percent}
                  fallback={row.subscription_status ? c.quota : c.noPlan}
                />
              ),
              storage: (
                <QuotaValue
                  used={row.storage_used_bytes}
                  max={row.storage_limit_bytes}
                  label={c.storage}
                  format={formatBytes}
                  percent={percent}
                  fallback={row.subscription_status ? c.quota : c.noPlan}
                />
              ),
              status: <Badge tone={tones[row.usage_status]}>{c.states[row.usage_status]}</Badge>,
              action: (
                <AdminRowAction
                  href={"/admin/organizations/" + row.id}
                  label={ui.view + ": " + row.name}
                  kind="view"
                  iconOnly
                />
              ),
            },
          }))}
          footer={
            <>
              {report.data.total > 0 ? (
                <AdminListPagination page={lp.page} pageSize={lp.pageSize} total={report.data.total} />
              ) : null}
              <div className="space-y-1 px-4 py-3 text-xs text-muted">
                <p>
                  {c.timing}:{" "}
                  <time dateTime={report.data.measured_at}>{date.format(new Date(report.data.measured_at))} UTC</time>
                </p>
                <p>{c.thresholds}</p>
              </div>
            </>
          }
        />
      )}
      {historyWorkspace.success ? <WorkspaceUsageHistory orgId={historyWorkspace.data} locale={locale} /> : null}
      <Card className="mt-4">
        <CardHeader title={c.historyTitle} description={c.historyScope} />
        {historyResult.error || !history.success ? (
          <ErrorState title={c.historyFailure} />
        ) : history.data.length === 0 ? (
          <EmptyState title={c.historyEmpty} />
        ) : (
          <OptimusTable
            id="usage-history"
            labels={{ ...labels, empty: c.historyEmpty }}
            columns={[
              { key: "day", label: tc("date") + " (UTC)", required: true },
              { key: "workspaces", label: c.workspaceCount },
              { key: "seats", label: c.seats },
              { key: "storage", label: c.storage },
            ]}
            rows={history.data.map((entry) => ({
              key: entry.day_utc,
              cells: {
                day: <time dateTime={entry.day_utc}>{utcDate.format(new Date(entry.day_utc + "T00:00:00Z"))}</time>,
                workspaces: number.format(entry.workspaces),
                seats: number.format(entry.active_seats),
                storage: formatBytes(entry.storage_bytes),
              },
            }))}
          />
        )}
      </Card>
    </>
  );
}
