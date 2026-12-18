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
import { formatCurrency, formatDate } from "@/lib/utils";

export async function generateMetadata() {
  const t = await getTranslations("nav");
  return { title: t("billing") };
}

export default async function BillingPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<SearchParams>;
}) {
  const { locale } = await params;
  const access = await requirePlatform("billing.read");
  const t = await getTranslations("admin");
  const tn = await getTranslations("nav");
  const tc = await getTranslations("common");
  const lp = parseListParams(await searchParams, {
    sortable: ["issue_date", "due_date", "total"],
    defaultSort: "issue_date",
    filters: ["status"],
  });
  const supabase = await createClient();
  let query = supabase
    .from("billing_invoices")
    .select(
      "id, invoice_number, status, total, balance_due, currency, issue_date, due_date, organization_id, organizations(name)",
      { count: "exact" },
    )
    .order(lp.sort, { ascending: lp.direction === "asc" })
    .range(lp.from, lp.to);
  if (lp.filters.status) query = query.eq("status", lp.filters.status);
  if (lp.q) query = query.ilike("invoice_number", `%${escapeSearch(lp.q)}%`);
  const { data, count } = await query;
  return (
    <>
      <PageHeader
        title={tn("billing")}
        description={t("manualBilling")}
        actions={
          canPlatform(access, "billing.manage") ? (
            <Link href="/admin/billing/new" className={buttonClass()}>
              <Plus />
              {t("invoiceNew")}
            </Link>
          ) : undefined
        }
      />
      <TableToolbar
        filters={[
          {
            key: "status",
            label: tc("status"),
            options: ["draft", "issued", "partially_paid", "paid", "overdue", "void"].map((s) => ({
              value: s,
              label: t(`invoiceStatus.${s}` as "invoiceStatus.paid"),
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
                  #
                </th>
                <th scope="col" className="px-4 py-2 text-start font-medium">
                  {t("organization")}
                </th>
                <th scope="col" className="px-4 py-2 text-start font-medium">
                  {tc("status")}
                </th>
                <th scope="col" className="px-4 py-2 text-end font-medium">
                  {tc("total")}
                </th>
                <th scope="col" className="px-4 py-2 text-end font-medium">
                  {t("balanceDue")}
                </th>
                <th scope="col" className="px-4 py-2 text-start font-medium">
                  {t("dueDate")}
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
              {(data ?? []).map((i) => (
                <tr key={i.id}>
                  <td className="px-4 py-2.5">
                    <Link href={`/admin/billing/${i.id}`} className="font-mono text-xs hover:underline">
                      {i.invoice_number}
                    </Link>
                  </td>
                  <td className="px-4 py-2.5">{(i.organizations as unknown as { name: string } | null)?.name}</td>
                  <td className="px-4 py-2.5">
                    <StatusBadge status={i.status} label={t(`invoiceStatus.${i.status}` as "invoiceStatus.paid")} />
                  </td>
                  <td className="tabular px-4 py-2.5 text-end">{formatCurrency(i.total, i.currency, locale)}</td>
                  <td className="tabular px-4 py-2.5 text-end">{formatCurrency(i.balance_due, i.currency, locale)}</td>
                  <td className="px-4 py-2.5 text-xs">{formatDate(i.due_date, locale)}</td>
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
