import { getTranslations } from "next-intl/server";
import { Pagination } from "@/components/data-table/pagination";
import { TableToolbar } from "@/components/data-table/table-toolbar";
import { StatusBadge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { Link } from "@/i18n/navigation";
import { requirePlatform } from "@/lib/auth/platform";
import { parseListParams, type SearchParams } from "@/lib/list-params";
import { createClient } from "@/lib/supabase/server";
import { formatCurrency, formatDate } from "@/lib/utils";

export async function generateMetadata() {
  const t = await getTranslations("nav");
  return { title: t("subscriptions") };
}

export default async function SubscriptionsPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<SearchParams>;
}) {
  const { locale } = await params;
  await requirePlatform("subscriptions.read");
  const t = await getTranslations("admin");
  const tn = await getTranslations("nav");
  const tc = await getTranslations("common");
  const lp = parseListParams(await searchParams, {
    sortable: ["current_period_end", "created_at"],
    defaultSort: "current_period_end",
    defaultDirection: "asc",
    filters: ["status"],
  });
  const supabase = await createClient();
  let query = supabase
    .from("subscriptions")
    .select(
      "id, organization_id, status, billing_cycle, price, currency, current_period_end, trial_ends_at, organizations(name), package_versions(version, packages!package_versions_package_id_fkey(name))",
      { count: "exact" },
    )
    .order(lp.sort, { ascending: lp.direction === "asc", nullsFirst: false })
    .range(lp.from, lp.to);
  if (lp.filters.status) query = query.eq("status", lp.filters.status);
  const { data, count } = await query;
  type Row = NonNullable<typeof data>[number] & {
    organizations: { name: string } | null;
    package_versions: { version: number; packages: { name: string } | null } | null;
  };
  return (
    <>
      <PageHeader title={tn("subscriptions")} />
      <TableToolbar
        searchable={false}
        filters={[
          {
            key: "status",
            label: tc("status"),
            options: ["trialing", "active", "grace", "suspended", "expired", "cancelled"].map((s) => ({
              value: s,
              label: t(`subStatus.${s}` as "subStatus.active"),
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
                  {t("organization")}
                </th>
                <th scope="col" className="px-4 py-2 text-start font-medium">
                  {t("orgWizard.package")}
                </th>
                <th scope="col" className="px-4 py-2 text-start font-medium">
                  {tc("status")}
                </th>
                <th scope="col" className="px-4 py-2 text-start font-medium">
                  {tc("amount")}
                </th>
                <th scope="col" className="px-4 py-2 text-start font-medium">
                  {t("endsAt")}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {((data ?? []) as unknown as Row[]).map((s) => (
                <tr key={s.id}>
                  <td className="px-4 py-2.5">
                    <Link
                      href={`/admin/organizations/${s.organization_id}?tab=subscription`}
                      className="font-medium hover:underline"
                    >
                      {s.organizations?.name}
                    </Link>
                  </td>
                  <td className="px-4 py-2.5">
                    {s.package_versions?.packages?.name}{" "}
                    <span className="text-xs text-muted">v{s.package_versions?.version}</span>
                  </td>
                  <td className="px-4 py-2.5">
                    <StatusBadge status={s.status} label={t(`subStatus.${s.status}` as "subStatus.active")} />
                  </td>
                  <td className="tabular px-4 py-2.5">
                    {formatCurrency(s.price, s.currency, locale)}{" "}
                    <span className="text-xs text-muted">/ {s.billing_cycle}</span>
                  </td>
                  <td className="px-4 py-2.5 text-xs">{formatDate(s.current_period_end ?? s.trial_ends_at, locale)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <Pagination page={lp.page} pageSize={lp.pageSize} total={count ?? 0} />
      </Card>
    </>
  );
}
