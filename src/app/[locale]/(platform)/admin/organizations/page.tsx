import { PageHeader } from "@/components/ui/page-header";
import { ArrowDown, ArrowUp, ArrowUpDown, Building2, Plus } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { AdminListPagination, AdminListToolbar, AdminRowAction } from "@/components/platform/admin-list-controls";
import { StatusBadge } from "@/components/ui/badge";
import { buttonClass } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ErrorState } from "@/components/ui/feedback";
import { OptimusTable } from "@/components/platform/optimus-table";
import { organizationOptimusCopy } from "@/features/platform/organization-optimus-copy";
import { OptimusListMetrics, optimusMetricIcons } from "@/features/platform/optimus-commercial-ui";
import { organizationAdminCopy } from "@/features/platform/organization-admin-copy";
import {
  latestOrganizationSubscription,
  organizationStatuses,
  parseOrganizations,
} from "@/features/platform/organization-admin-model";
import {
  customerState,
  customerStateLabel,
  subscriptionKeyDate,
  usableCustomerStates,
} from "@/features/platform/customer-state";
import { PlatformSavedViews } from "@/features/platform/audit-saved-filters";
import { platformUsageCopy } from "@/features/platform/platform-usage-copy";
import { Link } from "@/i18n/navigation";
import { requirePlatform } from "@/lib/auth/platform";
import { buildQueryString, escapeSearch, type SearchParams } from "@/lib/list-params";
import { canPlatform } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { formatBytes, formatDate } from "@/lib/utils";

const path = "/admin/organizations";
type Sub = {
  id: string;
  created_at: string;
  status: string;
  current_period_end: string | null;
  trial_ends_at: string | null;
  grace_ends_at: string | null;
  suspended_at: string | null;
  updated_at: string;
  cancelled_at: string | null;
  package_versions: { version: number; packages: { name: string } | null } | null;
};
type OrganizationRow = {
  id: string;
  name: string;
  slug: string;
  city: string | null;
  status: string;
  storage_used_bytes: number;
  created_at: string;
  customer_state?: string | null;
};

export async function generateMetadata() {
  const t = await getTranslations("nav");
  return { title: t("organizations") };
}

export default async function OrganizationsPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<SearchParams>;
}) {
  const { locale } = await params;
  const access = await requirePlatform("organizations.read");
  const [t, tn, tc] = await Promise.all([getTranslations("admin"), getTranslations("nav"), getTranslations("common")]);
  const canViewSubscription = canPlatform(access, "subscriptions.read");
  const editable = canPlatform(access, "organizations.manage");
  const copy = organizationAdminCopy(locale);
  const sp = await searchParams;
  const lp = parseOrganizations(sp);
  const supabase = await createClient();
  const usable: string[] = [...usableCustomerStates];
  const fields = "id,name,slug,status,city,storage_used_bytes,created_at";
  const listQuery = (combined: boolean) => {
    let query = supabase
      .from("organizations")
      .select((combined ? fields + ",customer_state" : fields) as "*", { count: "exact" })
      .order(lp.sort, { ascending: lp.direction === "asc" })
      .order("id")
      .range(lp.from, lp.to);
    if (lp.q) {
      const term = escapeSearch(lp.q);
      query = query.or("name.ilike.%" + term + "%,slug.ilike.%" + term + "%,contact_email.ilike.%" + term + "%");
    }
    if (!lp.status) return query;
    if (!combined) return query.eq("status", lp.status);
    return query.in("customer_state", lp.status === "active" ? usable : [lp.status]);
  };
  const month = new Date(new Date().toISOString().slice(0, 7) + "-01T00:00:00Z").toISOString();
  const overviewCount = () => supabase.from("organizations").select("id", { count: "exact", head: true });
  const [listed, totalOrgs, activeOrgs, newOrgs] = await Promise.all([
    listQuery(true),
    overviewCount(),
    overviewCount().in("customer_state", usable),
    overviewCount().gte("created_at", month),
  ]);
  // A database without the combined status still lists its customers by their own status.
  const { data, count, error } = listed.error?.code === "42703" ? await listQuery(false) : listed;
  const rows = (data ?? []) as unknown as OrganizationRow[];
  const subscriptions =
    canViewSubscription && rows.length
      ? await supabase
          .from("subscriptions")
          .select(
            "id, organization_id, created_at, updated_at, status, current_period_end, trial_ends_at, grace_ends_at, suspended_at, cancelled_at, package_versions(version, packages!package_versions_package_id_fkey(name))",
            { count: "exact" },
          )
          .in(
            "organization_id",
            rows.map((organization) => organization.id),
          )
          .order("created_at", { ascending: false })
          .order("id")
      : { data: [], count: 0, error: null };
  const subscriptionUnavailable = Boolean(
    subscriptions.error || (subscriptions.count ?? 0) > (subscriptions.data?.length ?? 0),
  );
  const subscriptionsByOrg = new Map<string, Sub[]>();
  for (const entry of (subscriptions.data ?? []) as unknown as (Sub & { organization_id: string })[]) {
    const list = subscriptionsByOrg.get(entry.organization_id) ?? [];
    list.push(entry);
    subscriptionsByOrg.set(entry.organization_id, list);
  }

  const ui = organizationOptimusCopy(locale);
  const next = (
    <Link href={path + "/new"} className={buttonClass()}>
      <Plus aria-hidden="true" />
      {t("newOrganization")}
    </Link>
  );
  const retry = (
    <Link href={path + buildQueryString(sp, {})} className={buttonClass("outline")}>
      {copy.retry}
    </Link>
  );
  const filtered = Boolean(lp.q || lp.status || lp.page > 1);
  const savedQuery = buildQueryString(
    {},
    {
      status: lp.status,
      sort: lp.sort === "name" ? lp.sort : undefined,
      dir: lp.direction === "asc" || lp.sort === "name" ? lp.direction : undefined,
    },
  );
  const toolbar = (
    <AdminListToolbar
      savedViews={
        <PlatformSavedViews area="organizations" query={savedQuery} scopeKey={access.userId} locale={locale} />
      }
      resultCount={error ? undefined : (count ?? 0)}
      sort={{
        label:
          lp.sort === "name"
            ? ui.sortName
            : lp.direction === "asc"
              ? locale === "ar"
                ? "الأقدم أولاً"
                : "Oldest organization"
              : locale === "ar"
                ? "الأحدث أولاً"
                : "Newest organization",
        options: [
          {
            label: locale === "ar" ? "الأحدث أولاً" : "Newest organization",
            href: path + buildQueryString(sp, { sort: null, dir: null, page: null }),
          },
          {
            label: locale === "ar" ? "الأقدم أولاً" : "Oldest organization",
            href: path + buildQueryString(sp, { sort: "created_at", dir: "asc", page: null }),
          },
          { label: ui.sortName, href: path + buildQueryString(sp, { sort: "name", dir: "asc", page: null }) },
        ],
      }}
      filters={[
        {
          key: "status",
          label: tc("status"),
          emptyLabel: ui.anyStatus,
          options: organizationStatuses.map((value) => ({ value, label: customerStateLabel(value, locale) })),
        },
      ]}
      searchPlaceholder={locale === "ar" ? "ابحث عن مؤسسة…" : "Search organizations…"}
    />
  );
  const sortableHeading = (key: "name" | "created_at", title: string, action: string) => {
    const active = lp.sort === key;
    const dir = active ? (lp.direction === "asc" ? "desc" : "asc") : key === "name" ? "asc" : "desc";
    const Icon = active ? (lp.direction === "asc" ? ArrowUp : ArrowDown) : ArrowUpDown;
    return (
      <Link
        href={path + buildQueryString(sp, { sort: key, dir, page: 1 })}
        className="inline-flex max-w-full items-center gap-1.5 rounded px-0.5 hover:text-foreground"
        aria-label={
          title +
          " — " +
          action +
          ": " +
          (dir === "asc" ? (locale === "ar" ? "تصاعدي" : "ascending") : locale === "ar" ? "تنازلي" : "descending")
        }
        title={action}
      >
        {title}
        <Icon size={13} aria-hidden />
      </Link>
    );
  };
  const columns = [
    {
      key: "organization",
      label: tc("name"),
      heading: sortableHeading("name", tc("name"), ui.sortName),
      required: true,
      className: "min-w-40",
    },
    { key: "status", label: tc("status"), className: "whitespace-nowrap" },
    ...(canViewSubscription
      ? [
          { key: "package", label: t("orgWizard.package"), className: "min-w-36" },
          { key: "subscription", label: tn("subscriptions"), className: "whitespace-nowrap" },
        ]
      : []),
    { key: "storage", label: t("storage"), className: "whitespace-nowrap" },
    {
      key: "created",
      label: tc("createdAt"),
      heading: sortableHeading("created_at", tc("createdAt"), ui.sortDate),
      className: "whitespace-nowrap",
    },
    { key: "actions", label: ui.action, className: "whitespace-nowrap" },
  ];
  const tableRows = rows.map((organization) => {
    const sub = latestOrganizationSubscription(subscriptionsByOrg.get(organization.id) ?? []);
    const date = sub ? subscriptionKeyDate(sub, locale) : null;
    const state = customerState(organization.customer_state) ?? customerState(organization.status) ?? "active";
    const href = path + "/" + organization.id;
    return {
      key: organization.id,
      cells: {
        organization: (
          <div className="flex items-center gap-2.5">
            <span className="grid size-9 shrink-0 place-items-center rounded-lg border border-primary/15 bg-primary-soft text-primary">
              <Building2 className="size-4" aria-hidden />
            </span>
            <div className="min-w-0">
              <Link href={href} className="font-semibold hover:underline">
                <bdi>{organization.name}</bdi>
              </Link>
              <p className="text-xs font-normal text-muted">
                <bdi>{organization.slug}</bdi>
                {organization.city ? " · " + organization.city : ""}
              </p>
            </div>
          </div>
        ),
        status: <StatusBadge status={state} label={customerStateLabel(state, locale)} />,
        package: subscriptionUnavailable
          ? copy.unavailable
          : sub?.package_versions?.packages
            ? sub.package_versions.packages.name + " v" + sub.package_versions.version
            : "—",
        subscription: subscriptionUnavailable ? (
          copy.unavailable
        ) : sub ? (
          <span className="text-xs">
            {date ? (
              <>
                <span className="block text-muted">{date.label}</span>
                <span className={date.ended ? "font-medium text-danger" : undefined}>{date.value}</span>
              </>
            ) : (
              t(`subStatus.${sub.status}` as "subStatus.active")
            )}
          </span>
        ) : (
          copy.noSubscription
        ),
        storage: <span className="text-xs text-muted">{formatBytes(organization.storage_used_bytes)}</span>,
        created: (
          <time dateTime={organization.created_at} className="text-xs text-muted">
            {formatDate(organization.created_at, locale)}
          </time>
        ),
        actions: (
          <div className="flex items-center gap-1">
            <AdminRowAction href={href} label={ui.view + ": " + organization.name} kind="view" iconOnly />
            {editable ? (
              <AdminRowAction
                href={href + "?tab=edit"}
                label={ui.edit + ": " + organization.name}
                kind="edit"
                iconOnly
              />
            ) : null}
          </div>
        ),
      },
    };
  });
  return (
    <>
      <PageHeader
        title={tn("organizations")}
        description={copy.listIntro}
        actions={
          <>
            {canViewSubscription ? (
              <Link href="/admin/usage" className={buttonClass("outline", "md")}>
                {platformUsageCopy(locale).title}
              </Link>
            ) : null}
            {editable ? next : null}
          </>
        }
      />
      <OptimusListMetrics
        locale={locale}
        items={[
          {
            label: locale === "ar" ? "إجمالي المؤسسات" : "Total organizations",
            value: totalOrgs.error ? null : totalOrgs.count,
            icon: optimusMetricIcons.total,
            href: path,
          },
          {
            label: locale === "ar" ? "عملاء يستخدمون النظام" : "Can use the CRM",
            value: activeOrgs.error ? null : activeOrgs.count,
            icon: optimusMetricIcons.active,
            href: path + "?status=active",
          },
          {
            label: locale === "ar" ? "المؤسسات الجديدة هذا الشهر" : "New this month",
            value: newOrgs.error ? null : newOrgs.count,
            icon: optimusMetricIcons.recent,
            href: path + "?sort=created_at&dir=desc",
          },
        ]}
      />
      {error ? (
        <Card>
          {toolbar}
          <ErrorState title={copy.loadError} action={retry} />
        </Card>
      ) : (
        <OptimusTable
          id="organizations"
          allowExport={editable}
          sync={{ table: "organizations", account: access.userId }}
          columns={columns}
          rows={tableRows}
          labels={{ columns: ui.customize, reset: ui.reset, empty: filtered ? copy.noMatches : copy.noOrganizations }}
          toolbar={toolbar}
          footer={
            (count ?? 0) > 0 ? (
              <AdminListPagination page={lp.page} pageSize={lp.pageSize} total={count ?? 0} />
            ) : undefined
          }
        />
      )}
    </>
  );
}
