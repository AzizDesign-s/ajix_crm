import { pendingSubscriptionRequests } from "@/features/platform/subscription-pending-requests";
import { PackageChangePanel } from "@/features/platform/package-change-panel";
import { RestrictedLinkManagementPanel } from "@/features/platform/restricted-link-management-panel";
import { RestrictedCapacityInquiryPanel } from "@/features/platform/restricted-capacity-inquiry-panel";
import { RestrictedCapacityReviewStatus } from "@/features/platform/restricted-capacity-review-status";
import { RestrictedMemberLicensePanel } from "@/features/platform/restricted-member-license-panel";
import { RestrictedCapacityPanel } from "@/features/platform/restricted-capacity-panel";
import { WorkspaceLicenseRequestPanel } from "@/features/platform/workspace-license-request-panel";
import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { Banknote, CalendarClock, HardDrive, UsersRound } from "lucide-react";
import { Badge, StatusBadge } from "@/components/ui/badge";
import { buttonClass } from "@/components/ui/button";
import { Card, CardBody, CardHeader, StatCard } from "@/components/ui/card";
import { Alert, EmptyState, ErrorState } from "@/components/ui/feedback";
import { PageHeader, DescriptionList, LinkTabs } from "@/components/ui/page-header";
import { subscriptionKeyDate } from "@/features/platform/customer-state";
import { commercialCopy } from "@/features/platform/commercial-copy";
import { OptimusCommercialDetail } from "@/features/platform/optimus-commercial-ui";
import { organizationId } from "@/features/platform/organization-admin-model";
import { SubscriptionActions } from "@/features/platform/subscription-actions";
import { Link } from "@/i18n/navigation";
import { requirePlatform } from "@/lib/auth/platform";
import { go } from "@/lib/auth/redirect";
import { first, type SearchParams } from "@/lib/list-params";
import { canPlatform } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { formatBytes, formatCurrency, formatDate, formatDateTime, formatNumber } from "@/lib/utils";

const list = "/admin/subscriptions";
const currentStates = ["trialing", "active", "grace", "suspended"];

type PackageInfo = { name: string; is_available: boolean; current_version_id: string | null };
type Offer = {
  id: string;
  version: number;
  monthly_price: number | null;
  annual_price: number | null;
  packages: PackageInfo | null;
};
type Sub = {
  id: string;
  organization_id: string;
  status: string;
  billing_cycle: string;
  price: number;
  currency: string;
  current_period_start: string | null;
  current_period_end: string | null;
  trial_ends_at: string | null;
  grace_ends_at: string | null;
  suspended_at: string | null;
  updated_at: string;
  cancelled_at: string | null;
  user_limit: number | null;
  storage_limit_mb: number | null;
  scheduled_change: unknown;
  organizations: { name: string } | null;
  package_versions: Pick<Offer, "id" | "version" | "packages"> | null;
};

export async function generateMetadata() {
  const t = await getTranslations("nav");
  return { title: t("subscriptions") };
}

export default async function SubscriptionDetail({
  params,
  searchParams,
}: {
  params: Promise<{ id: string; locale: string }>;
  searchParams: Promise<SearchParams>;
}) {
  const access = await requirePlatform("subscriptions.read");
  if (!canPlatform(access, "organizations.read")) return go("/unauthorized?reason=platform_permission");
  const { id, locale } = await params;
  if (!organizationId.safeParse(id).success) notFound();
  const asked = first((await searchParams).view);
  const path = list + "/" + id;
  const [t, tc, tn, tp] = await Promise.all([
    getTranslations("admin"),
    getTranslations("common"),
    getTranslations("nav"),
    getTranslations("platformPages"),
  ]);
  const c = commercialCopy(locale);
  const db = await createClient();
  const { data, error } = await db
    .from("subscriptions")
    .select(
      "id,organization_id,updated_at,status,billing_cycle,price,currency,current_period_start,current_period_end,trial_ends_at,grace_ends_at,suspended_at,cancelled_at,user_limit,storage_limit_mb,scheduled_change,organizations(name),package_versions(id,version,packages!package_versions_package_id_fkey(name))",
    )
    .eq("id", id)
    .maybeSingle();
  const back = (
    <Link href={list} className={buttonClass("outline")}>
      {c.backSubscriptions}
    </Link>
  );
  if (error)
    return (
      <Card>
        <ErrorState title={c.loadFailed} body={c.loadHelp} action={back} />
      </Card>
    );
  if (!data) notFound();
  const sub = data as unknown as Sub;
  const current = () =>
    db
      .from("subscriptions")
      .select("id")
      .eq("organization_id", sub.organization_id)
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .limit(1);
  const preferred = await current().in("status", currentStates).maybeSingle();
  const active = !preferred.error && !preferred.data ? await current().maybeSingle() : preferred;
  const historical = Boolean(active.data && active.data.id !== id);
  const canManage = !active.error && active.data?.id === id && canPlatform(access, "subscriptions.manage");
  const view = asked === "history" || asked === "requests" || (asked === "licences" && canManage) ? asked : "overview";
  const orgName = sub.organizations?.name ?? t("organization");
  const orgHref = "/admin/organizations/" + sub.organization_id;
  const status = (value: string) => t(("subStatus." + value) as "subStatus.active");
  const description = (p: Sub["package_versions"] | null) =>
    p?.packages?.name ? p.packages.name + " v" + p.version : "—";
  const scheduled =
    sub.scheduled_change && typeof sub.scheduled_change === "object" && !Array.isArray(sub.scheduled_change)
      ? (sub.scheduled_change as Record<string, unknown>)
      : null;
  const nextId =
    typeof scheduled?.package_version_id === "string" && organizationId.safeParse(scheduled.package_version_id).success
      ? scheduled.package_version_id
      : null;
  const nextDate = typeof scheduled?.effective_at === "string" ? scheduled.effective_at : null;
  const [waiting, offers, nextVersion, events] = await Promise.all([
    pendingSubscriptionRequests(sub.organization_id, sub.id),
    canManage && view === "overview"
      ? db
          .from("package_versions")
          .select(
            "id,version,monthly_price,annual_price,packages!package_versions_package_id_fkey(name,is_available,current_version_id)",
          )
          .eq("is_published", true)
          .order("created_at", { ascending: false })
      : Promise.resolve({ data: null, error: null }),
    nextId && view === "overview"
      ? db
          .from("package_versions")
          .select("id,version,packages!package_versions_package_id_fkey(name)")
          .eq("id", nextId)
          .maybeSingle()
      : Promise.resolve({ data: null, error: null }),
    view === "history"
      ? db
          .from("subscription_history")
          .select("event,from_status,to_status,created_at")
          .eq("organization_id", sub.organization_id)
          .eq("subscription_id", id)
          .order("created_at", { ascending: false })
          .order("id", { ascending: false })
          .limit(30)
      : Promise.resolve({ data: null, error: null }),
  ]);
  const versions = ((offers.data ?? []) as unknown as Offer[])
    .filter((version) => version.packages?.is_available && version.packages.current_version_id === version.id)
    .map((version) => ({
      value: version.id,
      label: version.packages!.name + " v" + version.version,
      monthly: version.monthly_price,
      annual: version.annual_price,
    }));
  const keyDate = subscriptionKeyDate(sub, locale);
  const packageValue = description(sub.package_versions);
  const cycle = sub.billing_cycle === "monthly" ? c.monthly : sub.billing_cycle === "annual" ? c.annual : c.cycleCustom;
  const eventLabels: Record<string, string> = {
    activate: t("activate"),
    renew: t("renew"),
    start_trial: t("startTrial"),
    new_subscription: c.newSubscription,
    change_package: t("changePackage"),
    update_limits: t("limits"),
    suspend: t("suspend"),
    reactivate: t("reactivate"),
    expire: t("expire"),
    cancel: t("cancelSubscription"),
    cancel_scheduled_change: c.removeScheduledHelp,
  };
  return (
    <>
      <PageHeader
        title={orgName}
        description={packageValue === "—" ? c.subscriptionsIntro : packageValue}
        breadcrumbs={[{ label: tn("subscriptions"), href: list }, { label: orgName }]}
        meta={
          <>
            <StatusBadge status={sub.status} label={status(sub.status)} />
            <Badge>{cycle}</Badge>
          </>
        }
        actions={
          <>
            <Link href={orgHref} className={buttonClass("outline")}>
              {tp("openOrganization")}
            </Link>
          </>
        }
      />
      {historical ? (
        <Alert
          title={c.historical}
          action={
            <Link href={list + "/" + active.data?.id} className={buttonClass("outline", "sm")}>
              {c.currentSubscription}
            </Link>
          }
        >
          {c.historicalBody}
        </Alert>
      ) : null}
      {active.error ? <Alert tone="warning">{c.loadHelp}</Alert> : null}
      <LinkTabs
        active={view}
        tabs={[
          { key: "overview", label: tc("overview"), href: path },
          ...(canManage ? [{ key: "licences", label: tp("licences"), href: path + "?view=licences" }] : []),
          { key: "requests", label: tp("requests"), href: path + "?view=requests", count: waiting || undefined },
          { key: "history", label: t("history"), href: path + "?view=history" },
        ]}
      />
      {view === "history" ? (
        <Card>
          <CardHeader title={t("history")} />
          {events.error ? (
            <ErrorState title={c.loadFailed} body={c.loadHelp} />
          ) : !events.data?.length ? (
            <EmptyState title={c.historyEmpty} />
          ) : (
            <ol className="divide-y divide-border">
              {events.data.map((event, index) => (
                <li
                  key={event.created_at + ":" + index}
                  className="flex flex-wrap justify-between gap-2 px-5 py-3 text-sm sm:px-6"
                >
                  <div className="grid gap-1">
                    <p className="font-semibold">{eventLabels[event.event] ?? event.event.replaceAll("_", " ")}</p>
                    <p className="text-xs text-muted">
                      {[event.from_status, event.to_status].filter(Boolean).map(status).join(" \u2192 ")}
                    </p>
                  </div>
                  <time className="text-xs text-muted" dateTime={event.created_at}>
                    {formatDateTime(event.created_at, locale)}
                  </time>
                </li>
              ))}
            </ol>
          )}
        </Card>
      ) : null}
      {view === "overview" ? (
        <div className="space-y-5">
          <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
            <StatCard
              label={tc("amount")}
              value={formatCurrency(sub.price, sub.currency, locale)}
              hint={cycle}
              icon={<Banknote />}
              color="money"
            />
            <StatCard
              label={keyDate?.ended ? keyDate.label : c.periodEnds}
              value={keyDate?.ended ? keyDate.value : formatDate(sub.current_period_end, locale)}
              icon={<CalendarClock />}
              color="time"
            />
            <StatCard
              label={t("userLimit")}
              value={sub.user_limit === null ? "—" : formatNumber(sub.user_limit, locale)}
              icon={<UsersRound />}
              color="people"
            />
            <StatCard
              label={tp("storageLimit")}
              value={
                sub.storage_limit_mb === null ? "—" : <bdi dir="ltr">{formatBytes(sub.storage_limit_mb * 1048576)}</bdi>
              }
              icon={<HardDrive />}
              color="documents"
            />
          </div>
          <OptimusCommercialDetail>
            <Card>
              <CardHeader title={tc("details")} />
              <CardBody>
                <DescriptionList
                  items={[
                    { label: t("orgWizard.package"), value: packageValue },
                    { label: t("startsAt"), value: formatDate(sub.current_period_start, locale) },
                    ...(sub.trial_ends_at
                      ? [{ label: c.trialEnds, value: formatDate(sub.trial_ends_at, locale) }]
                      : []),
                    ...(sub.grace_ends_at
                      ? [{ label: c.graceEnds, value: formatDate(sub.grace_ends_at, locale) }]
                      : []),
                  ]}
                />
              </CardBody>
            </Card>
            <div className="min-w-0 space-y-5 sm:space-y-6">
              {scheduled ? (
                <Card>
                  <CardHeader title={t("scheduledChange")} />
                  <CardBody>
                    {nextVersion.error ? <Alert tone="warning">{c.loadHelp}</Alert> : null}
                    <DescriptionList
                      items={[
                        {
                          label: c.scheduledTarget,
                          value: description(nextVersion.data as unknown as Sub["package_versions"]),
                        },
                        { label: c.scheduledDate, value: formatDate(nextDate, locale) },
                      ]}
                    />
                  </CardBody>
                </Card>
              ) : null}
              {canManage ? (
                <Card>
                  <CardHeader title={c.manageSubscription} />
                  <CardBody className="space-y-3">
                    {offers.error ? <Alert tone="warning">{c.packageRequired}</Alert> : null}
                    <SubscriptionActions
                      orgId={sub.organization_id}
                      orgName={orgName}
                      trialEndsAt={sub.trial_ends_at}
                      status={sub.status}
                      versions={versions}
                      currentVersionId={sub.package_versions?.id}
                      currentCycle={sub.billing_cycle}
                      hasPeriodEnd={Boolean(sub.current_period_end)}
                      scheduled={Boolean(scheduled)}
                    />
                  </CardBody>
                </Card>
              ) : null}
            </div>
          </OptimusCommercialDetail>
        </div>
      ) : null}
      {view === "licences" ? (
        <div className="space-y-5">
          <p className="max-w-3xl text-sm text-muted">{tp("licencesIntro")}</p>
          {canManage ? <RestrictedCapacityPanel subscription={sub.id} locale={locale} /> : null}
          {canManage && sub.package_versions?.id && canPlatform(access, "organizations.manage") ? (
            <RestrictedCapacityReviewStatus
              organization={sub.organization_id}
              subscription={sub.id}
              version={sub.package_versions.id}
              locale={locale}
            />
          ) : null}
          {canManage && sub.package_versions?.id && canPlatform(access, "organizations.manage") ? (
            <RestrictedMemberLicensePanel
              organization={sub.organization_id}
              subscription={sub.id}
              version={sub.package_versions.id}
              locale={locale}
            />
          ) : null}
          {canManage && sub.package_versions?.id && canPlatform(access, "organizations.manage") ? (
            <RestrictedLinkManagementPanel
              organization={sub.organization_id}
              subscription={sub.id}
              version={sub.package_versions.id}
              locale={locale}
            />
          ) : null}
        </div>
      ) : null}
      {view === "requests" ? (
        <div className="space-y-5">
          <p className="max-w-3xl text-sm text-muted">{tp("requestsIntro")}</p>
          {canPlatform(access, "organizations.read") ? (
            <WorkspaceLicenseRequestPanel
              target={sub.id}
              locale={locale}
              scope="platform"
              canManage={canPlatform(access, "subscriptions.manage")}
            />
          ) : null}
          {canPlatform(access, "organizations.read") && canPlatform(access, "subscriptions.read") ? (
            <>
              <RestrictedCapacityInquiryPanel
                organization={sub.organization_id}
                subscription={sub.id}
                locale={locale}
                canManage={canManage && canPlatform(access, "organizations.manage")}
              />
              <PackageChangePanel
                organization={sub.organization_id}
                subscription={sub.id}
                locale={locale}
                canManage={canManage && canPlatform(access, "organizations.manage")}
              />
            </>
          ) : null}
        </div>
      ) : null}
    </>
  );
}
