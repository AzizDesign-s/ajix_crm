import { PageHeader } from "@/components/ui/page-header";
import { AdminListPagination, AdminListToolbar, AdminRowAction } from "@/components/platform/admin-list-controls";
import { Plus } from "lucide-react";
import { optimusCreateButtonClass } from "@/components/platform/optimus-create-form";
import { getTranslations } from "next-intl/server";

import { OptimusPackageForm } from "@/features/platform/optimus-package-form";
import { Badge } from "@/components/ui/badge";
import { buttonClass } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState, ErrorState } from "@/components/ui/feedback";
import { commercialTableLabels, OptimusListMetrics } from "@/features/platform/optimus-commercial-ui";
import { OptimusTable } from "@/components/platform/optimus-table";
import { commercialCopy } from "@/features/platform/commercial-copy";
import { PackageCatalogActions } from "@/features/platform/package-catalog-actions";
import {
  currentPackageVersion,
  filterCatalog,
  getPackageCatalog,
  packageStatus,
} from "@/features/platform/package-catalog";
import { Link } from "@/i18n/navigation";
import { requirePlatform } from "@/lib/auth/platform";
import { buildQueryString, first, parseListParams, type SearchParams } from "@/lib/list-params";
import { formatCurrency } from "@/lib/utils";

const path = "/admin/packages";
export async function generateMetadata() {
  const t = await getTranslations("nav");
  return { title: t("packages") };
}

export default async function PackagesPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<SearchParams>;
}) {
  const { locale } = await params;
  await requirePlatform("packages.manage");
  const search = await searchParams;
  const c = commercialCopy(locale);
  const t = await getTranslations("admin");
  const tc = await getTranslations("common");
  const tn = await getTranslations("nav");

  if (first(search.new) === "1") return <OptimusPackageForm />;

  const { data, error } = await getPackageCatalog();
  const list = filterCatalog(data ?? [], first(search.q), first(search.status), first(search.tier));
  const lp = parseListParams(search, { sortable: [], defaultSort: "name" });
  const order = first(search.order);
  if (order === "descending") list.sort((a, b) => b.name.localeCompare(a.name, locale) || a.id.localeCompare(b.id));
  if (order === "tier")
    list.sort(
      (a, b) => a.tier.localeCompare(b.tier) || a.name.localeCompare(b.name, locale) || a.id.localeCompare(b.id),
    );
  const page = Math.min(lp.page, Math.max(1, Math.ceil(list.length / lp.pageSize)));
  const rows = list.slice((page - 1) * lp.pageSize, page * lp.pageSize);
  const filtered = Boolean(first(search.q) || first(search.status) || first(search.tier));
  const newPackage = (
    <Link className={optimusCreateButtonClass()} href={path + "?new=1"}>
      <Plus aria-hidden="true" />
      {t("packageNew")}
    </Link>
  );
  const headers = [tc("name"), c.tier, tc("status"), c.version, c.monthly, c.annual, c.actions] as const;

  const toolbar = (
    <AdminListToolbar
      resultCount={error ? undefined : list.length}
      filters={[
        {
          key: "status",
          label: tc("status"),
          options: (["live", "draft", "archived"] as const).map((value) => ({ value, label: c[value] })),
        },
        {
          key: "tier",
          label: c.tier,
          options: ["starter", "professional", "enterprise", "custom"].map((value) => ({ value, label: value })),
        },
        {
          key: "order",
          label: c.sort,
          options: [
            {
              value: "descending",
              label:
                locale === "ar"
                  ? "\u0627\u0644\u0627\u0633\u0645 \u062a\u0646\u0627\u0632\u0644\u064a\u064b\u0627"
                  : "Name descending",
            },
            { value: "tier", label: c.tier },
          ],
        },
      ]}
    >
      {rows.length ? (
        <a
          href={"/" + locale + path + "/export" + buildQueryString(search, { page: null, size: null, new: null })}
          className={buttonClass("outline", "sm")}
        >
          {tc("export")}
        </a>
      ) : null}
    </AdminListToolbar>
  );
  return (
    <>
      <PageHeader title={tn("packages")} description={c.catalog} actions={newPackage} />
      {!error ? (
        <OptimusListMetrics
          locale={locale}
          items={[
            { label: locale === "ar" ? "إجمالي الباقات" : "Total packages", value: (data ?? []).length },
            {
              label: c.live,
              href: path + "?status=live",
              value: (data ?? []).filter((p) => packageStatus(p) === "live").length,
            },
            {
              label: c.draft,
              href: path + "?status=draft",
              value: (data ?? []).filter((p) => packageStatus(p) === "draft").length,
            },
          ]}
        />
      ) : null}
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
            title={filtered ? c.noMatches : c.noPackages}
            body={filtered ? undefined : c.noPackagesBody}
            action={
              filtered ? (
                <a className={buttonClass("outline")} href={"/" + locale + path}>
                  {c.clear}
                </a>
              ) : (
                newPackage
              )
            }
          />
        ) : (
          <OptimusTable
            id="commercial-packages"
            allowExport
            toolbar={toolbar}
            columns={[
              {
                key: "name",
                label: headers[0],
                required: true,
                sort: {
                  direction: order === "descending" ? "desc" : order === "tier" ? undefined : "asc",
                  href:
                    path +
                    buildQueryString(search, { order: order === "descending" ? null : "descending", page: null }),
                },
              },
              {
                key: "tier",
                label: headers[1],
                sort: {
                  direction: order === "tier" ? "asc" : undefined,
                  href: path + buildQueryString(search, { order: "tier", page: null }),
                },
              },
              { key: "status", label: headers[2], required: false },
              { key: "version", label: headers[3], required: false },
              { key: "monthly", label: headers[4], required: false },
              { key: "annual", label: headers[5], required: false },
              { key: "actions", label: headers[6], required: true, menu: true },
            ]}
            labels={commercialTableLabels(locale, c.noPackages)}
            rows={rows.map((p) => {
              const v = currentPackageVersion(p),
                status = packageStatus(p),
                href = path + "/" + p.id;
              return {
                key: p.id,
                cells: {
                  name: (
                    <>
                      <Link href={href} className="font-semibold hover:underline">
                        {p.name}
                      </Link>
                      <p className="text-xs text-muted">{p.key}</p>
                    </>
                  ),
                  tier: <>{p.tier}</>,
                  status: (
                    <>
                      <Badge tone={status === "live" ? "green" : status === "draft" ? "indigo" : "slate"}>
                        {c[status]}
                      </Badge>
                    </>
                  ),
                  version: <>{v ? "v" + v.version : "—"}</>,
                  monthly: <>{v?.monthly_price != null ? formatCurrency(v.monthly_price, v.currency, locale) : "—"}</>,
                  annual: <>{v?.annual_price != null ? formatCurrency(v.annual_price, v.currency, locale) : "—"}</>,
                  actions: (
                    <>
                      <div className="flex items-center gap-1 whitespace-nowrap">
                        <span className="hidden sm:inline-flex">
                          <AdminRowAction href={href + "?view=pricing"} label={c.editPricing} kind="edit" />
                        </span>
                        <PackageCatalogActions
                          id={p.id}
                          name={p.name}
                          available={p.is_available}
                          neverPublished={!p.current_version_id && !p.package_versions.some((x) => x.is_published)}
                        />
                      </div>
                    </>
                  ),
                },
              };
            })}
            footer={<AdminListPagination page={page} pageSize={lp.pageSize} total={list.length} />}
          />
        )}
      </Card>
    </>
  );
}
