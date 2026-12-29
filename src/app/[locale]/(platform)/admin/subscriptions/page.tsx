import { PageHeader } from "@/components/ui/page-header";
import { AdminListPagination, AdminListToolbar, AdminRowAction } from "@/components/platform/admin-list-controls";
import { getTranslations } from "next-intl/server";

import { StatusBadge } from "@/components/ui/badge";
import { provisioningJourney } from "@/features/platform/provisioning-journey-copy";
import { buttonClass } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState, ErrorState } from "@/components/ui/feedback";

import { commercialTableLabels, OptimusListMetrics } from "@/features/platform/optimus-commercial-ui";
import { OptimusTable } from "@/components/platform/optimus-table";

import { PlatformSavedViews } from "@/features/platform/audit-saved-filters";
import { countMetricDays, metricDayWindow } from "@/features/platform/list-kpi-chart";
import { subscriptionDeadline, subscriptionDeadlineOptions } from "@/features/platform/subscription-deadlines";
import { commercialCopy } from "@/features/platform/commercial-copy";
import { Link } from "@/i18n/navigation";
import { requirePlatform } from "@/lib/auth/platform";
import { buildQueryString, escapeSearch, first, parseListParams, type SearchParams } from "@/lib/list-params";
import { canPlatform } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { formatCurrency, formatDate } from "@/lib/utils";
import { redirect } from "next/navigation";

const path = "/admin/subscriptions";
const statuses = ["trialing", "active", "grace", "suspended", "expired", "cancelled"] as const;
const cycles = ["monthly", "annual", "custom"] as const;

export async function generateMetadata() {
  const t = await getTranslations("nav");
  return { title: t("subscriptions") };
}
type Row = {
  id: string;
  organization_id: string;
  status: (typeof statuses)[number];
  billing_cycle: (typeof cycles)[number];
  price: number;
  currency: string;
  current_period_end: string | null;
  trial_ends_at: string | null;
  grace_ends_at: string | null;
  organizations: { name: string } | null;
  package_versions: { version: number; packages: { name: string } | null } | null;
};

export default async function SubscriptionsPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<SearchParams>;
}) {
  const { locale } = await params;
  const access = await requirePlatform("subscriptions.read");
  const canViewOrg = canPlatform(access, "organizations.read");
  const canCreateOrg = canPlatform(access, "organizations.manage");
  const journey = provisioningJourney(locale);
  const raw = await searchParams;
  const t = await getTranslations("admin");
  const tn = await getTranslations("nav");
  const tc = await getTranslations("common");
  const c = commercialCopy(locale);
  const sort = first(raw.order);
  const lp = parseListParams(raw, {
    sortable: ["created_at", "current_period_end"],
    defaultSort: "current_period_end",
    filters: ["status", "cycle", "deadline"],
  });
  const search = canViewOrg ? lp.q : "";
  const status = statuses.find((s) => s === lp.filters.status);
  const cycle = cycles.find((s) => s === lp.filters.cycle);
  const deadline = subscriptionDeadline(lp.filters.deadline, new Date());
  const deadlineCopy =
    locale === "ar"
      ? { label: "المواعيد", past: "مواعيد فاتت", "7": "خلال 7 أيام", "30": "خلال 30 يومًا", "90": "خلال 90 يومًا" }
      : {
          label: "Renewal, trial, or grace deadline",
          past: "Deadline passed",
          "7": "Next 7 days",
          "30": "Next 30 days",
          "90": "Next 90 days",
        };
  const savedQuery = buildQueryString(
    {},
    {
      status,
      cycle,
      order: sort === "latest" || sort === "newest" ? sort : undefined,
      deadline: deadline?.key,
    },
  );
  const db = await createClient();
  const relation = search ? "organizations!inner(name)" : "organizations(name)";
  let query = db
    .from("subscriptions")
    .select(
      "id,organization_id,status,billing_cycle,price,currency,current_period_end,trial_ends_at,grace_ends_at," +
        relation +
        ",package_versions(version,packages!package_versions_package_id_fkey(name))",
      { count: "exact" },
    )
    .order(sort === "newest" ? "created_at" : "current_period_end", {
      ascending: sort !== "latest" && sort !== "newest",
      nullsFirst: false,
    })
    .order("id")
    .range(lp.from, lp.to);
  if (search) query = query.ilike("organizations.name", "%" + escapeSearch(search) + "%");
  if (status) query = query.eq("status", status);
  if (cycle) query = query.eq("billing_cycle", cycle);
  if (deadline) query = query.or(deadline.filter);
  const overviewCount = () => db.from("subscriptions").select("id", { count: "exact", head: true });
  const { start: trendStart, end: trendEnd } = metricDayWindow(new Date());
  const trendLimit = 501;
  const [{ data, count, error }, totalSubs, activeSubs, trialSubs, recentSubs] = await Promise.all([
    query,
    overviewCount(),
    overviewCount().eq("status", "active"),
    overviewCount().eq("status", "trialing"),
    db
      .from("subscriptions")
      .select("created_at")
      .gte("created_at", new Date(trendStart).toISOString())
      .lt("created_at", new Date(trendEnd).toISOString())
      .limit(trendLimit),
  ]);
  const recent = recentSubs.data;
  const trend =
    !recentSubs.error && recent && recent.length < trendLimit
      ? countMetricDays(
          recent.map(({ created_at }) => created_at),
          trendStart,
        )
      : undefined;
  const rows = (data ?? []) as unknown as Row[];
  if (lp.page > 1 && (error?.code === "PGRST103" || (!error && (count ?? 0) > 0 && rows.length === 0))) {
    const next = new URLSearchParams();
    for (const [k, v] of Object.entries(raw)) {
      const val = first(v);
      if (k !== "page" && val) next.set(k, val);
    }
    redirect("/" + locale + path + (next.size ? "?" + next.toString() : ""));
  }
  const filtered = Boolean(search || status || cycle || deadline);
  const orgs = (
    <Link href="/admin/organizations" className={buttonClass("outline")}>
      {c.viewOrganizations}
    </Link>
  );
  const cycleLabels = { monthly: c.monthly, annual: c.annual, custom: c.cycleCustom };
  const headers = [
    t("organization"),
    t("orgWizard.package"),
    tc("status"),
    tc("amount"),
    c.dateLabel,
    c.actions,
  ] as const;

  const toolbar = (
    <AdminListToolbar
      savedViews={
        <PlatformSavedViews area="subscriptions" query={savedQuery} scopeKey={access.userId} locale={locale} />
      }
      resultCount={error ? undefined : (count ?? 0)}
      searchable={canViewOrg}
      searchPlaceholder={c.organizationSearch}
      filters={[
        {
          key: "status",
          label: tc("status"),
          options: statuses.map((value) => ({ value, label: t("subStatus." + value) })),
        },
        { key: "cycle", label: c.billingCycle, options: cycles.map((value) => ({ value, label: cycleLabels[value] })) },
        {
          key: "deadline",
          label: deadlineCopy.label,
          options: subscriptionDeadlineOptions.map((value) => ({ value, label: deadlineCopy[value] })),
        },
        {
          key: "order",
          label: c.sort,
          options: [
            { value: "earliest", label: c.earliest },
            { value: "latest", label: c.latest },
            { value: "newest", label: c.newest },
          ],
        },
      ]}
    />
  );
  return (
    <>
      <PageHeader
        title={tn("subscriptions")}
        description={journey.subscriptionIntro}
        actions={
          <div className="flex flex-wrap gap-2">
            {canCreateOrg ? (
              <Link href="/admin/organizations/new" className={buttonClass("primary")}>
                {journey.newWorkspace}
              </Link>
            ) : null}
            {canViewOrg ? orgs : null}
            <Link href="/admin/automation" className={buttonClass("outline")}>
              {locale === "ar" ? "معاينة الأتمتة" : "Automation preview"}
            </Link>
          </div>
        }
      />
      <OptimusListMetrics
        locale={locale}
        items={[
          {
            label: locale === "ar" ? "إجمالي الاشتراكات" : "Total subscriptions",
            value: totalSubs.error ? null : totalSubs.count,
            trend,
          },
          {
            label: t("subStatus.active"),
            href: path + "?status=active",
            value: activeSubs.error ? null : activeSubs.count,
          },
          {
            label: t("subStatus.trialing"),
            href: path + "?status=trialing",
            value: trialSubs.error ? null : trialSubs.count,
          },
        ]}
      />
      <Card className={rows.length ? "border-0 bg-transparent shadow-none" : undefined}>
        {!error && !rows.length ? <div className="p-4">{toolbar}</div> : null}
        {error ? (
          <ErrorState
            title={c.loadFailed}
            body={c.loadHelp}
            action={
              <a href={"/" + locale + path} className={buttonClass("outline")}>
                {c.retry}
              </a>
            }
          />
        ) : !rows.length ? (
          <EmptyState
            title={filtered ? c.noMatches : c.noSubscriptions}
            body={filtered ? undefined : c.noSubscriptionsBody}
            action={
              filtered ? (
                <Link className={buttonClass("outline")} href={path}>
                  {c.clear}
                </Link>
              ) : canViewOrg ? (
                orgs
              ) : undefined
            }
          />
        ) : (
          <>
            <OptimusTable
              id="commercial-subscriptions"
              allowExport={canPlatform(access, "subscriptions.manage")}
              sync={{ table: "subscriptions", account: access.userId }}
              toolbar={toolbar}
              columns={[
                { key: "workspace", label: headers[0], required: true },
                { key: "package", label: headers[1], required: false },
                { key: "status", label: headers[2], required: false },
                { key: "amount", label: headers[3], required: false, className: "whitespace-nowrap" },
                {
                  key: "date",
                  label: headers[4],
                  className: "whitespace-nowrap",
                  sort: {
                    direction: sort === "latest" ? "desc" : sort === "newest" ? undefined : "asc",
                    href:
                      path + buildQueryString(raw, { order: sort === "latest" ? "earliest" : "latest", page: null }),
                  },
                },
                { key: "actions", label: headers[5], required: true },
              ]}
              labels={commercialTableLabels(locale, c.noSubscriptions)}
              rows={rows.map((s) => {
                const trial = s.status === "trialing" && s.trial_ends_at;
                const grace = s.status === "grace" && s.grace_ends_at;
                const date = trial || grace || s.current_period_end;
                const href = path + "/" + s.id;
                return {
                  key: s.id,
                  cells: {
                    workspace: <>{s.organizations?.name ?? "—"}</>,
                    package: (
                      <>
                        {s.package_versions?.packages?.name ?? "—"}
                        {s.package_versions ? (
                          <span className="ms-1 text-xs text-muted">v{s.package_versions.version}</span>
                        ) : null}
                      </>
                    ),
                    status: (
                      <>
                        <StatusBadge status={s.status} label={t("subStatus." + s.status)} />
                      </>
                    ),
                    amount: (
                      <>
                        {formatCurrency(s.price, s.currency, locale)}
                        <p className="text-xs text-muted">{cycleLabels[s.billing_cycle] ?? "—"}</p>
                      </>
                    ),
                    date: (
                      <>
                        {date ? formatDate(date, locale) : "—"}
                        {date ? (
                          <p className="text-xs text-muted">
                            {trial ? c.trialEnds : grace ? c.graceEnds : c.periodEnds}
                          </p>
                        ) : null}
                      </>
                    ),
                    actions: (
                      <>
                        {canViewOrg ? (
                          <AdminRowAction href={href} label={c.openSubscription} kind="view" />
                        ) : (
                          <span className="text-xs text-muted" title={c.noAccess}>
                            —
                          </span>
                        )}
                      </>
                    ),
                  },
                };
              })}
              footer={<AdminListPagination page={lp.page} pageSize={lp.pageSize} total={count ?? 0} />}
            />
          </>
        )}
      </Card>
    </>
  );
}
