import { OverviewFact } from "@/features/platform/overview-fact";
import { OrganizationWorkspaceSetupProgress } from "@/features/platform/organization-workspace-setup-progress";
import { OrganizationEntitlementHistory } from "@/features/platform/organization-entitlement-history";
import { CreditCard, Database, Pencil, UsersRound } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { Badge, StatusBadge } from "@/components/ui/badge";
import { buttonClass } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Alert, EmptyState, ErrorState } from "@/components/ui/feedback";
import { PageHeader, DescriptionList, LinkTabs, SectionHeader } from "@/components/ui/page-header";
import { commercialTableLabels } from "@/features/platform/optimus-commercial-ui";
import { OptimusTable } from "@/components/platform/optimus-table";
import { OrgStatusControls, ResendOwnerInvite } from "@/features/platform/components";
import { OrganizationTimeline } from "@/features/platform/organization-timeline";
import { auditCopy } from "@/features/platform/audit-view-copy";
import { commercialCopy } from "@/features/platform/commercial-copy";
import { SubscriptionActions } from "@/features/platform/subscription-actions";
import { customerState, customerStateLabel, subscriptionKeyDate } from "@/features/platform/customer-state";
import { organizationAdminCopy } from "@/features/platform/organization-admin-copy";
import {
  latestOrganizationSubscription,
  organizationId,
  organizationTab,
  type OrganizationTab,
} from "@/features/platform/organization-admin-model";
import { OrganizationEntitlementControl } from "@/features/platform/organization-entitlement-control";
import { OrganizationPeople } from "@/features/platform/organization-people";
import { OrganizationPendingInvites } from "@/features/platform/organization-pending-invites";
import { OrganizationProfileForm } from "@/features/platform/organization-profile-form";
import {
  OrganizationOnboardingSignoffs,
  OrganizationOnboardingTasks,
} from "@/features/platform/organization-onboarding-tasks";
import { onboardingTaskList } from "@/features/platform/organization-onboarding-task-model";
import { OrganizationOnboarding } from "@/features/platform/organization-onboarding";
import { handoverBlockers, organizationOnboardingSnapshot } from "@/features/platform/organization-onboarding-model";
import { Link } from "@/i18n/navigation";
import { requirePlatform } from "@/lib/auth/platform";
import { buildQueryString, first, type SearchParams } from "@/lib/list-params";
import { canPlatform } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { formatBytes, formatCurrency, formatDate, formatDateTime } from "@/lib/utils";

export async function generateMetadata() {
  const t = await getTranslations("nav");
  return { title: t("organizations") };
}

export default async function OrganizationDetail({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string; id: string }>;
  searchParams: Promise<SearchParams>;
}) {
  const { locale, id } = await params;
  const access = await requirePlatform("organizations.read");
  const t = await getTranslations("admin");
  const tn = await getTranslations("nav");
  const tc = await getTranslations("common");
  const query = await searchParams;

  const ar = locale === "ar";
  const viewLabels = ar
    ? {
        onboarding: "إعداد مساحة العمل",
        workspace: "بيانات مساحة العمل",
        contact: "جهة الاتصال",
        viewPlan: "عرض الاشتراك",
        subscription: "الاشتراك",
        managePlan: "إدارة الاشتراك",
        modules: "الوحدات",
        packageAccess: "الوحدات المشمولة في الباقة",
        activation: "التفعيل في مساحة العمل",
        modulesIntro: "قد تشمل الباقة وحدة غير مفعّلة. استخدم تعديل الوصول لمنح وحدة أو إلغاء الوصول إليها.",
        back: "العودة إلى النظرة العامة",
      }
    : {
        onboarding: "Onboarding",
        workspace: "Workspace details",
        contact: "Contact information",
        viewPlan: "View subscription",
        subscription: "Subscription",
        managePlan: "Manage subscription",
        modules: "Modules",
        packageAccess: "Package inclusion",
        activation: "Workspace status",
        modulesIntro:
          "A module can be included in the plan but not activated. Use Access override to grant or revoke access for this workspace.",
        back: "Back to overview",
      };

  const requestedTab = first(query.tab);
  const c = commercialCopy(locale);
  const orgCopy = organizationAdminCopy(locale);
  const canManage = canPlatform(access, "organizations.manage");
  const canReadSubscriptions = canPlatform(access, "subscriptions.read");
  const accessTabs: OrganizationTab[] = ["overview", "onboarding"];
  if (canManage) accessTabs.push("edit");
  if (canReadSubscriptions) accessTabs.push("subscription");
  if (canPlatform(access, "modules.read")) accessTabs.push("modules");
  if (canPlatform(access, "billing.read")) accessTabs.push("billing");
  if (canPlatform(access, "audit.read")) accessTabs.push("audit");
  const tab = organizationTab(requestedTab, accessTabs);
  const targetSub = tab === "subscription" ? first(query.sub) : undefined;
  if (!organizationId.safeParse(id).success) notFound();

  const supabase = await createClient();
  const { data: org, error: organizationError } = await supabase
    .from("organizations")
    .select(
      "id,name,slug,industry,status,contact_name,contact_email,contact_phone,website,city,country,address,currency,storage_used_bytes,created_at,suspension_reason,data_retention_until",
    )
    .eq("id", id)
    .maybeSingle();
  const base = "/admin/organizations/" + id;
  const retry = (
    <Link href={base + "?tab=" + tab} className={buttonClass("outline")}>
      {orgCopy.retry}
    </Link>
  );
  if (organizationError)
    return (
      <Card>
        <ErrorState title={orgCopy.loadError} action={retry} />
      </Card>
    );
  if (!org) notFound();

  type Sub = {
    id: string;
    created_at: string;
    status: string;
    billing_cycle: string;
    price: number;
    currency: string;
    user_limit: number | null;
    storage_limit_mb: number | null;
    trial_ends_at: string | null;
    current_period_start: string | null;
    current_period_end: string | null;
    grace_ends_at: string | null;
    suspended_at: string | null;
    updated_at: string;
    cancelled_at: string | null;
    scheduled_change: Record<string, unknown> | null;
    package_versions: { id: string; version: number; packages: { name: string } | null } | null;
  };
  const [subscriptions, members] = await Promise.all([
    canReadSubscriptions
      ? supabase
          .from("subscriptions")
          .select(
            "id,created_at,updated_at,status,billing_cycle,price,currency,user_limit,storage_limit_mb,trial_ends_at,current_period_start,current_period_end,grace_ends_at,suspended_at,cancelled_at,scheduled_change,package_versions(id,version,packages!package_versions_package_id_fkey(name))",
          )
          .eq("organization_id", id)
          .order("created_at", { ascending: false })
          .order("id")
      : Promise.resolve({ data: [], error: null }),
    tab === "overview"
      ? supabase.rpc("platform_organization_active_seats", { p_org: id })
      : Promise.resolve({ data: null, error: null }),
  ]);
  const subs = (subscriptions.data ?? []) as unknown as Sub[];
  const subsError = subscriptions.error;
  const currentSub = latestOrganizationSubscription(subs);
  const sub = targetSub ? subs.find((entry) => entry.id === targetSub) : currentSub;
  const state =
    (org.status === "active" && currentSub ? customerState(currentSub.status) : customerState(org.status)) ?? "active";
  const endedDate = currentSub ? subscriptionKeyDate(currentSub, locale) : null;
  const endedItem = (entry: Sub) => {
    const date = subscriptionKeyDate(entry, locale);
    return date?.ended ? [{ label: date.label, value: date.value }] : [];
  };
  const activeMembers = members.error || members.data === null ? null : Number(members.data);
  let body: React.ReactNode;

  if (tab === "edit") {
    body = (
      <OrganizationProfileForm
        id={id}
        initial={{
          name: org.name,
          industry: org.industry,
          contact_name: org.contact_name,
          contact_email: org.contact_email,
          contact_phone: org.contact_phone,
          website: org.website,
          city: org.city,
          address: org.address,
        }}
      />
    );
  } else if (tab === "overview") {
    const number = new Intl.NumberFormat(locale);
    const seats =
      activeMembers === null
        ? orgCopy.unavailable
        : number.format(activeMembers) + (currentSub?.user_limit ? " / " + number.format(currentSub.user_limit) : "");
    const storage =
      formatBytes(org.storage_used_bytes) +
      (currentSub?.storage_limit_mb ? " / " + formatBytes(currentSub.storage_limit_mb * 1048576) : "");
    const packageName = currentSub?.package_versions?.packages?.name;
    body = (
      <div className="grid min-w-0 gap-5 sm:gap-6">
        {org.suspension_reason ? <Alert tone="warning">{org.suspension_reason}</Alert> : null}
        {org.data_retention_until ? (
          <Alert tone="danger">
            {t("purgeHint")} {formatDate(org.data_retention_until, locale)}
          </Alert>
        ) : null}
        <dl className="grid gap-3 sm:grid-cols-3">
          {canReadSubscriptions ? (
            <OverviewFact
              color={1}
              icon={<CreditCard />}
              label={viewLabels.subscription}
              value={subsError ? orgCopy.unavailable : (packageName ?? orgCopy.noSubscription)}
            >
              {currentSub && !subsError ? (
                <StatusBadge
                  status={currentSub.status}
                  label={t(("subStatus." + currentSub.status) as "subStatus.active")}
                />
              ) : null}
              <Link href={base + "?tab=subscription"} className="text-13 font-medium text-primary hover:underline">
                {viewLabels.viewPlan}
              </Link>
            </OverviewFact>
          ) : null}
          <OverviewFact
            color={2}
            icon={<UsersRound />}
            label={t("activeUsers")}
            value={activeMembers === null ? seats : <bdi dir="ltr">{seats}</bdi>}
            used={activeMembers !== null && currentSub?.user_limit ? activeMembers / currentSub.user_limit : undefined}
          >
            {members.error ? <span className="text-13 text-muted">{orgCopy.seatsError}</span> : null}
          </OverviewFact>
          <OverviewFact
            color={4}
            icon={<Database />}
            label={t("storage")}
            value={<bdi dir="ltr">{storage}</bdi>}
            used={
              currentSub?.storage_limit_mb
                ? org.storage_used_bytes / (currentSub.storage_limit_mb * 1048576)
                : undefined
            }
          />
        </dl>
        <div className="grid min-w-0 items-start gap-5 sm:gap-6 lg:grid-cols-2">
          <Card>
            <CardHeader
              title={viewLabels.workspace}
              actions={
                canManage ? (
                  <OrgStatusControls
                    orgId={org.id}
                    status={org.status}
                    slug={org.slug}
                    name={org.name}
                    canDelete={canPlatform(access, "organizations.delete")}
                  />
                ) : undefined
              }
            />
            <CardBody>
              <DescriptionList
                items={[
                  { label: t("orgWizard.slug"), value: <bdi>{org.slug}</bdi> },
                  { label: tc("currency"), value: org.currency },
                  { label: t("orgWizard.industry"), value: org.industry || "—" },
                  { label: tc("createdAt"), value: formatDateTime(org.created_at, locale) },
                ]}
              />
            </CardBody>
          </Card>
          <Card>
            <CardHeader title={viewLabels.contact} />
            <CardBody>
              <DescriptionList
                items={[
                  { label: t("orgWizard.contactPerson"), value: org.contact_name ?? "—" },
                  { label: tc("email"), value: org.contact_email ? <bdi>{org.contact_email}</bdi> : "—" },
                  { label: tc("phone"), value: org.contact_phone ? <bdi>{org.contact_phone}</bdi> : "—" },
                  { label: tc("city"), value: [org.city, org.country].filter(Boolean).join(", ") || "—" },
                ]}
              />
            </CardBody>
          </Card>
        </div>
        <OrganizationPeople orgId={org.id} locale={locale} />
      </div>
    );
  } else if (tab === "onboarding") {
    const canReadModules = canPlatform(access, "modules.read");
    const result =
      canReadModules || canManage ? await supabase.rpc("platform_organization_onboarding", { p_org: id }) : undefined;
    const taskResult = await supabase.rpc("platform_onboarding_tasks", { p_org: id });
    const tasks = onboardingTaskList.safeParse(taskResult.error ? null : taskResult.data);
    const checklist = organizationOnboardingSnapshot.safeParse(result?.error ? undefined : result?.data);
    const subscription =
      !canReadSubscriptions || subsError
        ? undefined
        : currentSub
          ? {
              status: currentSub.status,
              statusLabel: t(("subStatus." + currentSub.status) as "subStatus.active"),
              trial_ends_at: currentSub.trial_ends_at,
              packageLabel: currentSub.package_versions?.packages?.name
                ? currentSub.package_versions.packages.name + " v" + currentSub.package_versions.version
                : null,
            }
          : null;
    body = (
      <div className="space-y-5 sm:space-y-6">
        <OrganizationOnboarding
          locale={locale}
          base={base}
          status={org.status}
          statusLabel={t(`orgStatus.${org.status}` as "orgStatus.active")}
          subscription={subscription}
          snapshot={checklist.success ? checklist.data : undefined}
          canReadModules={canReadModules}
        />
        <OrganizationWorkspaceSetupProgress organization={id} locale={locale} />
        <OrganizationOnboardingTasks org={id} locale={locale} data={tasks.success ? tasks.data : null} />
        <Card id="owner-invitations" className="scroll-mt-24">
          <CardHeader title={locale === "ar" ? "دعوات المالك" : "Owner invitations"} description={orgCopy.ownerHelp} />
          <CardBody className="space-y-3">
            {canManage && org.status === "active" ? (
              <>
                <p className="text-sm text-muted">{orgCopy.invitedEmailHelp}</p>
                <ResendOwnerInvite orgId={org.id} defaultEmail="" />
              </>
            ) : (
              <p className="text-sm text-muted">{orgCopy.unavailable}</p>
            )}
            {canManage ? (
              <OrganizationPendingInvites org={org.id} locale={locale} allowReissue={org.status === "active"} />
            ) : null}
          </CardBody>
        </Card>
        <OrganizationOnboardingSignoffs
          org={id}
          locale={locale}
          data={tasks.success ? tasks.data : null}
          base={base}
          canReadSubscriptions={canReadSubscriptions}
          blockers={handoverBlockers({
            status: org.status,
            activeOwners: checklist.success ? checklist.data.activeOwners : undefined,
            subscription: !canReadSubscriptions || subsError ? undefined : (currentSub ?? null),
            openTasks: tasks.success ? tasks.data.tasks.filter((task) => task.status === "open").length : 0,
          })}
        />
      </div>
    );
  } else if (tab === "subscription") {
    const listLink = (
      <Link href="/admin/subscriptions" className={buttonClass("outline", "sm")}>
        {c.backSubscriptions}
      </Link>
    );
    const currentLink = (
      <Link href={"/admin/organizations/" + org.id + "?tab=subscription"} className={buttonClass("outline", "sm")}>
        {c.currentSubscription}
      </Link>
    );
    const readable = canPlatform(access, "subscriptions.read");
    const isHistorical = Boolean(sub && currentSub?.id !== sub.id);
    const canChange = readable && canPlatform(access, "subscriptions.manage") && !isHistorical;
    if (!readable || subsError || !sub) {
      body = (
        <Card>
          <div className="p-4">{listLink}</div>
          {!readable ? (
            <EmptyState title={c.noAccess} />
          ) : subsError ? (
            <ErrorState title={c.loadFailed} body={c.loadHelp} />
          ) : (
            <EmptyState
              title={targetSub ? c.noMatches : c.noSubscriptions}
              body={targetSub ? undefined : c.noSubscriptionsBody}
              action={targetSub ? currentLink : undefined}
            />
          )}
        </Card>
      );
    } else {
      const scheduled =
        sub.scheduled_change && typeof sub.scheduled_change === "object" && !Array.isArray(sub.scheduled_change)
          ? sub.scheduled_change
          : null;
      const nextVersionId = typeof scheduled?.package_version_id === "string" ? scheduled.package_version_id : null;
      const nextAt = typeof scheduled?.effective_at === "string" ? scheduled.effective_at : null;
      const [
        { data: versionRows, error: versionsError },
        { data: history, error: historyError },
        { data: nextVersion },
      ] = await Promise.all([
        canChange
          ? supabase
              .from("package_versions")
              .select(
                "id,version,monthly_price,annual_price,packages!package_versions_package_id_fkey(name,is_available,current_version_id)",
              )
              .eq("is_published", true)
              .order("created_at", { ascending: false })
          : Promise.resolve({ data: null, error: null }),
        supabase
          .from("subscription_history")
          .select("event,from_status,to_status,created_at")
          .eq("organization_id", id)
          .eq("subscription_id", sub.id)
          .order("created_at", { ascending: false })
          .limit(30),
        nextVersionId
          ? supabase
              .from("package_versions")
              .select("version,packages!package_versions_package_id_fkey(name)")
              .eq("id", nextVersionId)
              .maybeSingle()
          : Promise.resolve({ data: null }),
      ]);
      const offerRows = (versionRows ?? []) as unknown as {
        id: string;
        version: number;
        monthly_price: number | null;
        annual_price: number | null;
        packages: { name: string; is_available: boolean; current_version_id: string | null } | null;
      }[];
      const scheduledVersion = nextVersion as unknown as { version: number; packages: { name: string } | null } | null;
      const offered = offerRows
        .filter((v) => v.packages?.is_available && v.packages.current_version_id === v.id)
        .map((v) => ({
          value: v.id,
          label: (v.packages?.name ?? c.pricing) + " v" + v.version,
          monthly: v.monthly_price,
          annual: v.annual_price,
        }));
      const cycle =
        sub.billing_cycle === "monthly" ? c.monthly : sub.billing_cycle === "annual" ? c.annual : c.cycleCustom;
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
      body = (
        <div className="space-y-5 sm:space-y-6">
          {listLink}
          {isHistorical ? (
            <Alert title={c.historical} action={currentLink}>
              {c.historicalBody}
            </Alert>
          ) : null}
          <div className="grid min-w-0 items-start gap-5 sm:gap-6 xl:grid-cols-2">
            <Card>
              <CardHeader title={viewLabels.subscription} />
              <CardBody className="space-y-4">
                <DescriptionList
                  items={[
                    {
                      label: t("orgWizard.package"),
                      value: sub.package_versions?.packages?.name
                        ? sub.package_versions.packages.name + " v" + sub.package_versions.version
                        : "—",
                    },
                    {
                      label: tc("status"),
                      value: (
                        <StatusBadge status={sub.status} label={t(("subStatus." + sub.status) as "subStatus.active")} />
                      ),
                    },
                    { label: c.billingCycle, value: cycle },
                    { label: tc("amount"), value: formatCurrency(sub.price, sub.currency, locale) },
                    { label: t("startsAt"), value: formatDate(sub.current_period_start, locale) },
                    { label: c.periodEnds, value: formatDate(sub.current_period_end, locale) },
                    ...endedItem(sub),
                    ...(sub.trial_ends_at
                      ? [{ label: c.trialEnds, value: formatDate(sub.trial_ends_at, locale) }]
                      : []),
                    ...(sub.grace_ends_at
                      ? [{ label: c.graceEnds, value: formatDate(sub.grace_ends_at, locale) }]
                      : []),
                  ]}
                />
                {scheduled ? (
                  <Alert title={t("scheduledChange")}>
                    <p>
                      {c.scheduledTarget}:{" "}
                      <strong>
                        {scheduledVersion?.packages?.name
                          ? scheduledVersion.packages.name + " v" + scheduledVersion.version
                          : "—"}
                      </strong>
                    </p>
                    <p>
                      {c.scheduledDate}: <strong>{formatDate(nextAt, locale)}</strong>
                    </p>
                  </Alert>
                ) : null}
                {versionsError ? (
                  <Alert tone="danger" title={c.loadFailed}>
                    {c.packageRequired}
                  </Alert>
                ) : null}
                {canChange ? (
                  <section className="grid gap-3 border-t border-border pt-4" aria-label={viewLabels.managePlan}>
                    <h3 className="text-sm font-semibold">{viewLabels.managePlan}</h3>
                    <SubscriptionActions
                      orgId={org.id}
                      orgName={org.name}
                      trialEndsAt={sub.trial_ends_at}
                      status={sub.status}
                      versions={offered}
                      currentVersionId={sub.package_versions?.id}
                      currentCycle={sub.billing_cycle}
                      hasPeriodEnd={Boolean(sub.current_period_end)}
                      scheduled={Boolean(scheduled)}
                    />
                  </section>
                ) : null}
              </CardBody>
            </Card>
            <Card>
              <CardHeader title={t("history")} />
              {historyError ? (
                <ErrorState title={c.loadFailed} body={c.loadHelp} />
              ) : !history?.length ? (
                <EmptyState title={c.historyEmpty} />
              ) : (
                <ul className="divide-y divide-border">
                  {history.map((h, i) => (
                    <li
                      key={h.created_at + ":" + i}
                      className="flex flex-wrap justify-between gap-x-3 gap-y-1 px-5 py-3 text-sm"
                    >
                      <div>
                        <p className="font-medium">{eventLabels[h.event] ?? h.event.replaceAll("_", " ")}</p>
                        <p className="text-xs text-muted">
                          {h.from_status ? t(("subStatus." + h.from_status) as "subStatus.active") : ""}
                          {h.from_status && h.to_status ? " → " : ""}
                          {h.to_status ? t(("subStatus." + h.to_status) as "subStatus.active") : ""}
                        </p>
                      </div>
                      <time dateTime={h.created_at} className="text-xs text-muted">
                        {formatDateTime(h.created_at, locale)}
                      </time>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </div>
        </div>
      );
    }
  } else if (tab === "modules") {
    const [modules, overrides, activations, packageModules] = await Promise.all([
      supabase.from("modules").select("key,name,name_ar,category,is_available").order("sort_order"),
      supabase.rpc("platform_organization_module_overrides", { p_org: id }),
      supabase.from("organization_module_activations").select("module_key,is_active").eq("organization_id", id),
      sub?.package_versions
        ? supabase
            .from("package_version_modules")
            .select("module_key,inclusion")
            .eq("package_version_id", sub.package_versions.id)
        : Promise.resolve({ data: [], error: null }),
    ]);
    const ent = new Map(
      ((overrides.data ?? []) as { module_key: string; grant_type: "grant" | "revoke" }[]).map((entry) => [
        entry.module_key,
        entry.grant_type,
      ]),
    );
    const act = new Map((activations.data ?? []).map((entry) => [entry.module_key, entry.is_active]));
    const plan = new Map((packageModules.data ?? []).map((entry) => [entry.module_key, entry.inclusion]));
    const unavailable = modules.error || overrides.error || activations.error || packageModules.error || subsError;

    const canManageModules = canPlatform(access, "modules.manage");
    const moduleColumns = [
      { key: "module", label: viewLabels.modules, required: true, className: "min-w-44" },
      ...(canReadSubscriptions ? [{ key: "package", label: viewLabels.packageAccess }] : []),
      { key: "availability", label: viewLabels.activation },
      { key: "action", label: orgCopy.accessOverride },
    ];
    body = (
      <div className="grid min-w-0 gap-5 sm:gap-6">
        <SectionHeader title={viewLabels.modules} description={viewLabels.modulesIntro} className="mb-0" />
        {unavailable ? (
          <ErrorState title={orgCopy.loadError} action={retry} />
        ) : (
          <OptimusTable
            id="organization-module-access"
            columns={moduleColumns}
            labels={commercialTableLabels(locale, orgCopy.noModules)}
            rows={(modules.data ?? []).map((module) => {
              const system = module.category === "system";
              const inclusion = plan.get(module.key);
              const available = system || module.is_available;
              const category = ["system", "base", "optional"].includes(module.category)
                ? orgCopy[module.category as "system" | "base" | "optional"]
                : module.category;
              const active = system || (act.get(module.key) && ent.get(module.key) !== "revoke");
              const label = locale === "ar" ? (module.name_ar ?? module.name) : module.name;
              const override = ent.get(module.key) ?? null;
              return {
                key: module.key,
                cells: {
                  module: (
                    <>
                      <span className="block font-semibold">{label}</span>
                      <span className="text-xs text-muted">{category}</span>
                    </>
                  ),
                  package: (
                    <Badge
                      tone={
                        system || inclusion === "included" ? "green" : inclusion === "optional" ? "violet" : "slate"
                      }
                    >
                      {system || inclusion === "included"
                        ? t("included")
                        : inclusion === "optional"
                          ? t("optionalModule")
                          : t("notIncluded")}
                    </Badge>
                  ),
                  availability: (
                    <Badge tone={!available ? "amber" : active ? "green" : "slate"}>
                      {!available ? orgCopy.globalUnavailable : active ? orgCopy.activated : orgCopy.notActivated}
                    </Badge>
                  ),
                  action:
                    !system && canManageModules ? (
                      <OrganizationEntitlementControl
                        id={id}
                        moduleKey={module.key}
                        moduleName={label}
                        value={override}
                        available={available}
                      />
                    ) : override ? (
                      <Badge>{override === "grant" ? t("grant") : t("revoke")}</Badge>
                    ) : (
                      <span className="text-muted">—</span>
                    ),
                },
              };
            })}
          />
        )}
        <OrganizationEntitlementHistory orgId={id} locale={locale} />
      </div>
    );
  } else if (tab === "billing") {
    const { data: invoices, error: invoiceError } = await supabase
      .from("billing_invoices")
      .select("id, invoice_number, status, total, balance_due, currency, due_date")
      .eq("organization_id", id)
      .order("issue_date", { ascending: false })
      .order("id")
      .limit(100);
    body = (
      <Card>
        {invoiceError ? (
          <ErrorState title={orgCopy.loadError} action={retry} />
        ) : !(invoices ?? []).length ? (
          <EmptyState title={orgCopy.noBilling} />
        ) : (
          <ul className="divide-y divide-border">
            {(invoices ?? []).map((invoice) => (
              <li key={invoice.id} className="flex flex-wrap items-center gap-3 px-5 py-3 text-sm">
                <Link href={"/admin/billing/" + invoice.id} className="font-mono text-xs hover:underline">
                  {invoice.invoice_number}
                </Link>
                <StatusBadge
                  status={invoice.status}
                  label={t(`invoiceStatus.${invoice.status}` as "invoiceStatus.paid")}
                />
                <span className="tabular">{formatCurrency(invoice.total, invoice.currency, locale)}</span>
                <span className="text-xs text-muted">
                  {t("balanceDue")}{" "}
                  {invoice.status === "void" ? "—" : formatCurrency(invoice.balance_due, invoice.currency, locale)}
                </span>
                {invoice.due_date ? (
                  <span className="text-xs text-muted">
                    {t("dueDate")}: {formatDate(invoice.due_date, locale)}
                  </span>
                ) : null}
              </li>
            ))}
          </ul>
        )}
        {!invoiceError && canPlatform(access, "billing.manage") ? (
          <CardBody>
            <Link href={"/admin/billing/new?org=" + id} className={buttonClass("outline", "sm")}>
              {t("invoiceNew")}
            </Link>
          </CardBody>
        ) : null}
      </Card>
    );
  } else {
    const description = auditCopy(locale).openOrganizationAudit;
    body = (
      <div className="grid min-w-0 gap-4">
        <Card>
          <CardHeader
            title={tn("audit")}
            description={description}
            actions={
              <Link
                href={"/admin/audit" + buildQueryString({}, { organization_id: org.id })}
                className={buttonClass("outline", "sm")}
              >
                {tn("audit")}
              </Link>
            }
          />
        </Card>
        <OrganizationTimeline id={org.id} locale={locale} base={base} access={access} />
      </div>
    );
  }
  return (
    <>
      <PageHeader
        title={tab === "edit" ? orgCopy.edit : <bdi className="break-words">{org.name}</bdi>}
        description={tab === "edit" ? org.name : (org.industry ?? undefined)}
        meta={
          <>
            <StatusBadge status={state} label={customerStateLabel(state, locale)} />
            {endedDate?.ended ? (
              <span className="text-xs text-danger">
                {endedDate.label} {endedDate.value}
              </span>
            ) : null}
            <bdi className="text-xs text-muted">{org.slug}</bdi>
          </>
        }
        actions={
          canManage && tab !== "edit" ? (
            <Link href={base + "?tab=edit"} className={buttonClass("primary", "md")}>
              <Pencil aria-hidden />
              {orgCopy.edit}
            </Link>
          ) : tab === "edit" ? (
            <Link href={base} className={buttonClass("secondary", "md")}>
              {viewLabels.back}
            </Link>
          ) : undefined
        }
        breadcrumbs={[
          { label: tn("organizations"), href: "/admin/organizations" },
          { label: org.name, href: base },
          ...(tab === "edit" ? [{ label: orgCopy.edit }] : []),
        ]}
      />
      {tab !== "edit" ? (
        <LinkTabs
          active={tab}
          className="mb-4 min-w-0 flex-wrap gap-x-2 overflow-visible"
          itemClassName="min-h-11 min-w-0 max-w-full break-words whitespace-normal"
          tabs={[
            { key: "overview", label: tc("overview"), href: base },
            { key: "subscription", label: tn("subscriptions"), href: `${base}?tab=subscription` },
            { key: "modules", label: viewLabels.modules, href: `${base}?tab=modules` },
            { key: "onboarding", label: viewLabels.onboarding, href: base + "?tab=onboarding" },
            { key: "billing", label: tn("billing"), href: `${base}?tab=billing` },
            { key: "audit", label: tn("audit"), href: `${base}?tab=audit` },
          ].filter((item) => accessTabs.includes(item.key as OrganizationTab))}
        />
      ) : null}
      {requestedTab && !accessTabs.includes(requestedTab as OrganizationTab) ? (
        <Alert className="mb-4">{orgCopy.requestDenied}</Alert>
      ) : null}
      {body}
    </>
  );
}
