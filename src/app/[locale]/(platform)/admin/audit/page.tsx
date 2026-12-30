import { PageHeader } from "@/components/ui/page-header";
import { getTranslations } from "next-intl/server";
import { OptimusTable } from "@/components/platform/optimus-table";
import { OperationsInspectionSheet } from "@/features/platform/operations-inspection-sheet";
import { operationsStructureCopy } from "@/features/platform/operations-structure-copy";
import { AdminListPagination, AdminListToolbar } from "@/components/platform/admin-list-controls";
import { Badge } from "@/components/ui/badge";
import { buttonClass } from "@/components/ui/button";
import { EmptyState, ErrorState } from "@/components/ui/feedback";
import { PlatformSavedViews } from "@/features/platform/audit-saved-filters";
import { auditActionLabel } from "@/features/platform/audit-action-label";
import { auditCopy } from "@/features/platform/audit-view-copy";
import { auditActorTypes, auditQuery, auditResultSchema, auditScopes } from "@/features/platform/audit-view-model";
import { Link } from "@/i18n/navigation";
import { requirePlatform } from "@/lib/auth/platform";
import { buildQueryString, first, type SearchParams } from "@/lib/list-params";
import { canPlatform } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { formatDateTime, formatNumber } from "@/lib/utils";

const path = "/admin/audit";
export async function generateMetadata() {
  const t = await getTranslations("nav");
  return { title: t("audit") };
}

export default async function AuditPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<SearchParams>;
}) {
  const { locale } = await params;
  const access = await requirePlatform("audit.read");
  const t = await getTranslations("nav");
  const c = auditCopy(locale);
  const ui = operationsStructureCopy(locale);
  const sp = await searchParams;
  const query = auditQuery(sp);
  const org = query.rpcParameters.organization_id;
  const invalidOrganization = query.invalidOrganization || (org !== null && !canPlatform(access, "organizations.read"));
  const clearOrganization = path + buildQueryString(sp, { organization_id: null, page: null });
  const capped = query.list.from > 100000;
  const response =
    query.invalidFilters || query.invalidDate || invalidOrganization || capped
      ? null
      : await (await createClient()).rpc("platform_audit_read", { p: query.rpcParameters });
  const decoded = response && !response.error ? auditResultSchema.safeParse(response.data) : null;
  const result = decoded?.success ? decoded.data : null;
  const failed = !!response && !result;
  const platformLabel = (s: "platform" | "organization") => (s === "platform" ? c.platform : c.organizationScope);
  const resetPage = path + buildQueryString(sp, { page: null });
  const clearInvalidFilters = path + buildQueryString({}, { organization_id: org });
  const filterQuery = buildQueryString(
    {},
    {
      scope: query.rpcParameters.scope,
      actor_type: query.rpcParameters.actor_type,
      automatic: first(sp.automatic) === "show" ? "show" : null,
      organization_id: org,
      q: query.list.q,
      from: query.rpcParameters.from,
      to: query.rpcParameters.to,
    },
  );
  const canExport = !!result && canPlatform(access, "settings.manage");
  const filters = (
    <AdminListToolbar
      savedViews={
        !query.invalidDate && !query.invalidFilters ? (
          <PlatformSavedViews area="audit" query={filterQuery} scopeKey={access.userId} locale={locale} />
        ) : undefined
      }
      searchPlaceholder={c.search}
      resultCount={result?.total}
      filters={[
        { key: "scope", label: c.scope, options: auditScopes.map((value) => ({ value, label: platformLabel(value) })) },
        { key: "actor_type", label: c.actor, options: auditActorTypes.map((value) => ({ value, label: c[value] })) },
        {
          key: "automatic",
          label: locale === "ar" ? "أسطر الإعداد التلقائية" : "Automatic setup lines",
          emptyLabel: locale === "ar" ? "مخفية" : "Hidden",
          options: [{ value: "show", label: locale === "ar" ? "إظهارها" : "Show them" }],
        },
        { key: "from", label: c.from, type: "date" },
        { key: "to", label: c.to, type: "date" },
      ]}
    />
  );
  return (
    <>
      <PageHeader
        title={t("audit")}
        description={c.intro}
        actions={
          <div className="flex flex-wrap gap-2">
            <Link href="/admin/security" className={buttonClass("outline")}>
              {locale === "ar" ? "مركز الأمان" : "Security Center"}
            </Link>
            <Link href="/admin/settings?tab=security" className={buttonClass("ghost")}>
              {locale === "ar" ? "إعدادات الأمان" : "Security settings"}
            </Link>
          </div>
        }
      />
      {!query.showAutomatic && result ? (
        <p className="mb-3 text-13 text-muted">
          {locale === "ar"
            ? "تُخفى الأسطر التي يكتبها النظام تلقائياً عند إعداد مساحة عمل."
            : "Lines the system writes by itself, such as when a workspace is set up, are hidden."}{" "}
          <Link
            href={path + buildQueryString(sp, { automatic: "show", page: null })}
            className="font-medium text-primary hover:underline"
          >
            {locale === "ar" ? "إظهارها" : "Show them"}
          </Link>
        </p>
      ) : null}
      <section className="grid min-w-0 gap-4" aria-label={t("audit")}>
        {invalidOrganization ? (
          <ErrorState
            title={c.invalidOrganization}
            action={
              <Link href={clearOrganization} className={buttonClass("outline")}>
                {c.clearOrganization}
              </Link>
            }
          />
        ) : (
          <>
            {org ? (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-surface px-4 py-3 text-sm sm:px-5">
                <p>{c.organizationFilter}</p>
                <Link href={clearOrganization} className={buttonClass("ghost", "sm")}>
                  {c.clearOrganization}
                </Link>
              </div>
            ) : null}
            {!result ? <div className="min-w-0">{filters}</div> : null}
            {query.invalidFilters ? (
              <ErrorState
                title={locale === "ar" ? "عوامل تصفية سجل التدقيق غير صالحة" : "Invalid audit filters"}
                action={
                  <Link href={clearInvalidFilters} className={buttonClass("outline")}>
                    {locale === "ar" ? "إعادة ضبط عوامل التصفية" : "Reset filters"}
                  </Link>
                }
              />
            ) : query.invalidDate ? (
              <ErrorState title={c.invalidDate} />
            ) : null}
            {failed ? (
              <ErrorState
                title={c.error}
                action={
                  <a href={"/" + locale + path + buildQueryString(sp, {})} className={buttonClass("outline")}>
                    {c.retry}
                  </a>
                }
              />
            ) : null}
            {!query.invalidFilters && !query.invalidDate && capped && !result ? (
              <EmptyState
                title={query.filtered || capped ? c.noResults : c.empty}
                action={
                  capped || query.list.page > 1 ? (
                    <Link href={resetPage} className={buttonClass("outline")}>
                      {c.firstPage}
                    </Link>
                  ) : undefined
                }
              />
            ) : null}
            {result ? (
              <OptimusTable
                id="audit"
                sync={{ table: "audit", account: access.userId }}
                toolbar={filters}
                csvLink={
                  canExport
                    ? {
                        href: "/api/admin/audit.csv" + filterQuery,
                        label: locale === "ar" ? "تصدير CSV (أحدث 100)" : "Export CSV (latest 100)",
                      }
                    : undefined
                }
                emptyState={
                  <EmptyState
                    title={query.filtered || org || query.list.page > 1 ? c.noResults : c.empty}
                    action={
                      query.list.page > 1 ? (
                        <Link href={resetPage} className={buttonClass("outline")}>
                          {c.firstPage}
                        </Link>
                      ) : undefined
                    }
                    className="py-4"
                  />
                }
                columns={[
                  { key: "time", label: c.time, className: "whitespace-nowrap" },
                  { key: "scope", label: c.scope },
                  { key: "actor", label: c.actor },
                  { key: "action", label: c.action, required: true, className: "min-w-48" },
                  { key: "organization", label: c.organization },
                  { key: "details", label: ui.actions, required: true },
                ]}
                labels={{ columns: ui.columns, reset: ui.reset, empty: query.filtered ? c.noResults : c.empty }}
                footer={
                  result.total > 0 && result.rows.length > 0 ? (
                    <AdminListPagination page={query.list.page} pageSize={query.list.pageSize} total={result.total} />
                  ) : undefined
                }
                rows={result.rows.map((event) => ({
                  key: event.id,
                  cells: {
                    time: (
                      <time dateTime={event.created_at} className="text-xs text-muted">
                        {formatDateTime(event.created_at, locale, "UTC")}
                      </time>
                    ),
                    scope: (
                      <Badge tone={event.scope === "platform" ? "blue" : "slate"}>{platformLabel(event.scope)}</Badge>
                    ),
                    actor: c[event.actor_type],
                    action: (
                      <div className="space-y-0.5">
                        {auditActionLabel(event.action, locale) ? (
                          <p className="font-medium">{auditActionLabel(event.action, locale)}</p>
                        ) : null}
                        <bdi className="block font-mono text-xs break-all text-muted">{event.action}</bdi>
                      </div>
                    ),
                    organization: event.organization_name ?? (event.has_organization ? c.hiddenOrg : c.none),
                    details: (
                      <OperationsInspectionSheet
                        label={c.details}
                        title={auditActionLabel(event.action, locale) ?? event.action}
                      >
                        <dl className="space-y-4 text-sm">
                          {(
                            [
                              [c.action, event.action],
                              [c.entity, event.entity_type],
                              [c.eventId, event.id],
                              [c.scope, platformLabel(event.scope)],
                              [c.actor, c[event.actor_type]],
                              [
                                c.organization,
                                event.organization_name ?? (event.has_organization ? c.hiddenOrg : null),
                              ],
                              [c.time, formatDateTime(event.created_at, locale, "UTC")],
                              [c.actorId, event.actor_id],
                              [c.entityId, event.entity_id],
                              [c.requestId, event.request_id],
                              [c.fieldCount, formatNumber(event.field_count, locale)],
                            ] as const
                          )
                            .filter(([, value]) => value !== null)
                            .map(([label, value]) => (
                              <div key={label}>
                                <dt className="text-muted">{label}</dt>
                                <dd className="mt-1 break-words">
                                  <bdi>{value}</bdi>
                                </dd>
                              </div>
                            ))}
                        </dl>
                      </OperationsInspectionSheet>
                    ),
                  },
                }))}
              />
            ) : null}
          </>
        )}
      </section>
    </>
  );
}
