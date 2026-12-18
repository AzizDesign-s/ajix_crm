import { Plus } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { Pagination } from "@/components/data-table/pagination";
import { TableToolbar } from "@/components/data-table/table-toolbar";
import { StatusBadge } from "@/components/ui/badge";
import { buttonClass } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { Link } from "@/i18n/navigation";
import { requirePlatform } from "@/lib/auth/platform";
import { escapeSearch, parseListParams, type SearchParams } from "@/lib/list-params";
import { canPlatform } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { formatBytes, formatDate } from "@/lib/utils";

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
  const t = await getTranslations("admin");
  const tn = await getTranslations("nav");
  const tc = await getTranslations("common");
  const lp = parseListParams(await searchParams, {
    sortable: ["created_at", "name"],
    defaultSort: "created_at",
    filters: ["status"],
  });
  const supabase = await createClient();
  let query = supabase
    .from("organizations")
    .select(
      "id, name, slug, status, city, storage_used_bytes, created_at, subscriptions(status, current_period_end, package_versions(version, packages!package_versions_package_id_fkey(name)))",
      { count: "exact" },
    )
    .order(lp.sort, { ascending: lp.direction === "asc" })
    .range(lp.from, lp.to);
  if (lp.q)
    query = query.or(
      `name.ilike.%${escapeSearch(lp.q)}%,slug.ilike.%${escapeSearch(lp.q)}%,contact_email.ilike.%${escapeSearch(lp.q)}%`,
    );
  if (lp.filters.status) query = query.eq("status", lp.filters.status);
  const { data, count } = await query;
  type Sub = {
    status: string;
    current_period_end: string | null;
    package_versions: { version: number; packages: { name: string } | null } | null;
  };
  return (
    <>
      <PageHeader
        title={tn("organizations")}
        actions={
          canPlatform(access, "organizations.manage") ? (
            <Link href="/admin/organizations/new" className={buttonClass()}>
              <Plus />
              {t("newOrganization")}
            </Link>
          ) : undefined
        }
      />
      <TableToolbar
        filters={[
          {
            key: "status",
            label: tc("status"),
            options: ["active", "suspended", "archived", "offboarding"].map((s) => ({
              value: s,
              label: t(`orgStatus.${s}` as "orgStatus.active"),
            })),
          },
        ]}
      />
      <Card>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-surface-muted/60 text-xs text-muted">
              <tr>
                <th scope="col" className="px-4 py-2 text-start font-medium">
                  {tc("name")}
                </th>
                <th scope="col" className="px-4 py-2 text-start font-medium">
                  {tc("status")}
                </th>
                <th scope="col" className="px-4 py-2 text-start font-medium">
                  {t("orgWizard.package")}
                </th>
                <th scope="col" className="px-4 py-2 text-start font-medium">
                  {tn("subscriptions")}
                </th>
                <th scope="col" className="px-4 py-2 text-start font-medium">
                  {t("storage")}
                </th>
                <th scope="col" className="px-4 py-2 text-start font-medium">
                  {tc("createdAt")}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {(data ?? []).length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-10 text-center text-muted">
                    {tc("noResults")}
                  </td>
                </tr>
              ) : null}
              {(data ?? []).map((o) => {
                const subs = (o.subscriptions as unknown as Sub[]) ?? [];
                const sub =
                  subs.find((s) => ["trialing", "active", "grace", "suspended"].includes(s.status)) ?? subs[0];
                return (
                  <tr key={o.id} className="hover:bg-surface-muted/40">
                    <td className="px-4 py-2.5">
                      <Link href={`/admin/organizations/${o.id}`} className="font-medium hover:underline">
                        {o.name}
                      </Link>
                      <span className="block font-mono text-xs text-muted">{o.slug}</span>
                    </td>
                    <td className="px-4 py-2.5">
                      <StatusBadge status={o.status} label={t(`orgStatus.${o.status}` as "orgStatus.active")} />
                    </td>
                    <td className="px-4 py-2.5">
                      {sub?.package_versions?.packages?.name ?? "—"}{" "}
                      {sub?.package_versions ? (
                        <span className="text-xs text-muted">v{sub.package_versions.version}</span>
                      ) : null}
                    </td>
                    <td className="px-4 py-2.5">
                      {sub ? (
                        <StatusBadge status={sub.status} label={t(`subStatus.${sub.status}` as "subStatus.active")} />
                      ) : (
                        "—"
                      )}{" "}
                      <span className="text-xs text-muted">{formatDate(sub?.current_period_end, locale)}</span>
                    </td>
                    <td className="px-4 py-2.5 text-xs text-muted">{formatBytes(o.storage_used_bytes)}</td>
                    <td className="px-4 py-2.5 text-xs text-muted">{formatDate(o.created_at, locale)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <Pagination page={lp.page} pageSize={lp.pageSize} total={count ?? 0} />
      </Card>
    </>
  );
}
