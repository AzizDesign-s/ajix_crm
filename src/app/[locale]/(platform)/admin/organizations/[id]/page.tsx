import { OrganizationEntitlementHistory } from "@/features/platform/organization-entitlement-history";
import { Building2, Pencil } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { Badge, StatusBadge } from "@/components/ui/badge";
import { buttonClass } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Alert, EmptyState, ErrorState } from "@/components/ui/feedback";
import { DescriptionList, LinkTabs, PageHeader } from "@/components/ui/page-header";
import { OrgStatusControls, ResendOwnerInvite } from "@/features/platform/components";
import { OrganizationTimeline } from "@/features/platform/organization-timeline";
import { auditCopy } from "@/features/platform/audit-view-copy";
import { commercialCopy } from "@/features/platform/commercial-copy";
import { SubscriptionActions } from "@/features/platform/subscription-actions";
import { organizationAdminCopy } from "@/features/platform/organization-admin-copy";
import {
  latestOrganizationSubscription,
  organizationId,
  organizationTab,
  type OrganizationTab,
} from "@/features/platform/organization-admin-model";
import { OrganizationEntitlementControl } from "@/features/platform/organization-entitlement-control";
import { OrganizationPendingInvites } from "@/features/platform/organization-pending-invites";
import { OrganizationProfileForm } from "@/features/platform/organization-profile-form";
import { OrganizationOnboardingTasks } from "@/features/platform/organization-onboarding-tasks";
import { onboardingTaskList } from "@/features/platform/organization-onboarding-task-model";
import { OrganizationOnboarding } from "@/features/platform/organization-onboarding";
import { organizationOnboardingSnapshot } from "@/features/platform/organization-onboarding-model";
import { Link } from "@/i18n/navigation";
import { requirePlatform } from "@/lib/auth/platform";
import { buildQueryString, first, type SearchParams } from "@/lib/list-params";
import { canPlatform } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { formatBytes, formatCurrency, formatDate, formatDateTime } from "@/lib/utils";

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
  const requestedTab = first(query.tab);
  const c = commercialCopy(locale);
  const orgCopy = organizationAdminCopy(locale);
  const canManage = canPlatform(access, "organizations.manage");
  const canReadSubscriptions = canPlatform(access, "subscriptions.read");
  const accessTabs: OrganizationTab[] = ["overview"];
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
    scheduled_change: Record<string, unknown> | null;
    package_versions: { id: string; version: number; packages: { name: string } | null } | null;
  };
  const [subscriptions, members] = await Promise.all([
    canReadSubscriptions && (tab === "overview" || tab === "subscription" || tab === "modules")
      ? supabase
          .from("subscriptions")
          .select(
            "id,created_at,status,billing_cycle,price,currency,user_limit,storage_limit_mb,trial_ends_at,current_period_start,current_period_end,grace_ends_at,scheduled_change,package_versions(id,version,packages!package_versions_package_id_fkey(name))",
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
      <div className="grid gap-4 xl:grid-cols-2">
        <OrganizationOnboarding
          locale={locale}
          base={base}
          status={org.status}
          statusLabel={t(`orgStatus.${org.status}` as "orgStatus.active")}
          subscription={subscription}
          snapshot={checklist.success ? checklist.data : undefined}
          canReadModules={canReadModules}
        />
        <OrganizationOnboardingTasks org={id} locale={locale} data={tasks.success ? tasks.data : null} />
        <Card>
          <CardHeader
            title={tc("details")}
            actions={
              canManage ? (
                <OrgStatusControls
                  orgId={org.id}
                  status={org.status}
                  slug={org.slug}
                  canDelete={canPlatform(access, "organizations.delete")}
                />
              ) : undefined
            }
          />
          <CardBody>
            {org.suspension_reason ? (
              <Alert tone="warning" className="mb-4">
                {org.suspension_reason}
              </Alert>
            ) : null}
            {org.data_retention_until ? (
              <Alert tone="danger" className="mb-4">
                {t("purgeHint")} {formatDate(org.data_retention_until, locale)}
              </Alert>
            ) : null}
            {members.error ? (
              <Alert tone="warning" className="mb-4">
                {orgCopy.seatsError}
              </Alert>
            ) : null}
            <DescriptionList
              items={[
                {
                  label: tc("status"),
                  value: <StatusBadge status={org.status} label={t(`orgStatus.${org.status}` as "orgStatus.active")} />,
                },
                { label: t("orgWizard.slug"), value: <span className="font-mono">{org.slug}</span> },
                { label: tc("email"), value: org.contact_email ?? "—" },
                { label: tc("phone"), value: org.contact_phone ?? "—" },
                { label: tc("city"), value: [org.city, org.country].filter(Boolean).join(", ") || "—" },
                { label: tc("currency"), value: org.currency },
                {
                  label: t("activeUsers"),
                  value:
                    activeMembers === null
                      ? orgCopy.unavailable
                      : `${activeMembers}${sub?.user_limit ? ` / ${sub.user_limit}` : ""}`,
                },
                {
                  label: t("storage"),
                  value: `${formatBytes(org.storage_used_bytes)}${sub?.storage_limit_mb ? ` / ${formatBytes(sub.storage_limit_mb * 1048576)}` : ""}`,
                },
                { label: tc("createdAt"), value: formatDateTime(org.created_at, locale) },
              ]}
            />
          </CardBody>
        </Card>
        {canPlatform(access, "audit.read") ? (
          <OrganizationTimeline id={org.id} locale={locale} base={base} access={access} />
        ) : null}
        <Card>
          <CardHeader title={t("orgWizard.step3")} description={orgCopy.ownerHelp} />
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
        <div className="space-y-4">
          {listLink}
          {isHistorical ? (
            <Alert title={c.historical} action={currentLink}>
              {c.historicalBody}
            </Alert>
          ) : null}
          <div className="grid gap-4 xl:grid-cols-2">
            <Card>
              <CardHeader title={tn("subscriptions")} />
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
                  <SubscriptionActions
                    orgId={org.id}
                    status={sub.status}
                    versions={offered}
                    currentVersionId={sub.package_versions?.id}
                    currentCycle={sub.billing_cycle}
                    hasPeriodEnd={Boolean(sub.current_period_end)}
                    scheduled={Boolean(scheduled)}
                  />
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
    body = (
      <div className="space-y-4">
        <Card>
          {unavailable ? (
            <ErrorState title={orgCopy.loadError} action={retry} />
          ) : !(modules.data ?? []).length ? (
            <EmptyState title={orgCopy.noModules} />
          ) : (
            <ul className="divide-y divide-border">
              {(modules.data ?? []).map((module) => {
                const system = module.category === "system";
                const inclusion = plan.get(module.key);
                const available = system || module.is_available;
                const category = ["system", "base", "optional"].includes(module.category)
                  ? orgCopy[module.category as "system" | "base" | "optional"]
                  : module.category;
                const active = system || (act.get(module.key) && ent.get(module.key) !== "revoke");
                const label = locale === "ar" ? (module.name_ar ?? module.name) : module.name;
                return (
                  <li key={module.key} className="flex flex-wrap items-center gap-3 px-5 py-3">
                    <div className="min-w-0 flex-1 space-y-1 text-sm">
                      <div className="flex flex-wrap gap-2">
                        <span className="font-medium">{label}</span>
                        <Badge>{category}</Badge>
                        {system || canReadSubscriptions ? (
                          <Badge
                            tone={
                              system || inclusion === "included"
                                ? "green"
                                : inclusion === "optional"
                                  ? "violet"
                                  : "slate"
                            }
                          >
                            {system || inclusion === "included"
                              ? t("included")
                              : inclusion === "optional"
                                ? t("optionalModule")
                                : t("notIncluded")}
                          </Badge>
                        ) : null}
                        <Badge tone={available ? "slate" : "amber"}>
                          {available ? orgCopy.globalAvailable : orgCopy.globalUnavailable}
                        </Badge>
                        <Badge tone={active && available ? "blue" : "slate"}>
                          {active && available ? orgCopy.activated : orgCopy.notActivated}
                        </Badge>
                      </div>
                      {ent.has(module.key) ? (
                        <p className="text-xs text-muted">
                          {orgCopy.accessOverride}: {ent.get(module.key) === "grant" ? t("grant") : t("revoke")}
                        </p>
                      ) : null}
                    </div>
                    {!system && canPlatform(access, "modules.manage") ? (
                      <OrganizationEntitlementControl
                        id={id}
                        moduleKey={module.key}
                        moduleName={label}
                        value={ent.get(module.key) ?? null}
                        available={available}
                      />
                    ) : null}
                  </li>
                );
              })}
            </ul>
          )}
        </Card>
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
    );
  }
  return (
    <>
      <PageHeader
        title={
          <span className="inline-flex min-w-0 flex-wrap items-center gap-3">
            <span className="grid size-11 shrink-0 place-items-center rounded-xl border border-primary/20 bg-primary-soft text-primary">
              <Building2 className="size-5" aria-hidden />
            </span>
            <bdi className="min-w-0 break-words">{org.name}</bdi>
          </span>
        }
        description={org.industry ?? undefined}
        meta={
          <>
            <StatusBadge status={org.status} label={t(`orgStatus.${org.status}` as "orgStatus.active")} />
            <bdi className="text-xs text-muted">{org.slug}</bdi>
            <time dateTime={org.created_at} className="text-xs text-muted">
              {formatDate(org.created_at, locale)}
            </time>
          </>
        }
        actions={
          canManage && tab !== "edit" ? (
            <Link href={base + "?tab=edit"} className={buttonClass("gradient", "lg")}>
              <Pencil aria-hidden />
              {orgCopy.edit}
            </Link>
          ) : undefined
        }
        breadcrumbs={[{ label: tn("organizations"), href: "/admin/organizations" }, { label: org.name }]}
      />
      <LinkTabs
        active={tab}
        tabs={[
          { key: "overview", label: tc("overview"), href: base },
          { key: "edit", label: orgCopy.edit, href: base + "?tab=edit" },
          { key: "subscription", label: tn("subscriptions"), href: `${base}?tab=subscription` },
          { key: "modules", label: t("entitlements"), href: `${base}?tab=modules` },
          { key: "billing", label: tn("billing"), href: `${base}?tab=billing` },
          { key: "audit", label: tn("audit"), href: `${base}?tab=audit` },
        ].filter((item) => accessTabs.includes(item.key as OrganizationTab))}
      />
      {requestedTab && !accessTabs.includes(requestedTab as OrganizationTab) ? (
        <Alert className="mb-4">{orgCopy.requestDenied}</Alert>
      ) : null}
      {body}
    </>
  );
}
