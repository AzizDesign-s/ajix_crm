import { Plus } from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";
import { AdminListPagination, AdminListToolbar } from "@/components/platform/admin-list-controls";
import { OptimusTable } from "@/components/platform/optimus-table";
import { StatusBadge } from "@/components/ui/badge";
import { buttonClass } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState, ErrorState } from "@/components/ui/feedback";
import { OptimusCommercialHeader, commercialTableLabels } from "@/features/platform/optimus-commercial-ui";
import { memberNameMap, memberOptions } from "@/features/crm/lookups";
import { Link } from "@/i18n/navigation";
import { requirePermission } from "@/lib/auth/workspace";
import { buildQueryString, escapeSearch, parseListParams, type SearchParams } from "@/lib/list-params";
import { canWrite } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { formatCurrency, formatDate } from "@/lib/utils";

const INTERNAL = ["draft", "pending_approval", "changes_requested", "approved", "rejected"] as const;
const CUSTOMER = ["not_sent", "sent", "accepted", "declined", "expired"] as const;

export async function generateMetadata() {
  const t = await getTranslations("quotations");
  return { title: t("title") };
}

export default async function QuotationsPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const ctx = await requirePermission("quotations.read");
  const t = await getTranslations("quotations");
  const tc = await getTranslations("common");
  const locale = await getLocale();
  const params = await searchParams;
  const list = parseListParams(params, {
    sortable: ["created_at", "quote_number", "updated_at"],
    defaultSort: "created_at",
    filters: ["internal", "customer", "owner"],
  });
  const supabase = await createClient();
  let query = supabase
    .from("quotations")
    .select(
      "id, quote_number, title, currency, internal_status, customer_status, latest_version_no, owner_id, created_at, updated_at, contacts(full_name), companies(name), quotation_versions!quotations_current_version_fk(total, valid_until)",
      { count: "exact" },
    )
    .eq("organization_id", ctx.organization.id)
    .is("deleted_at", null);
  if (list.filters.internal) query = query.eq("internal_status", list.filters.internal);
  if (list.filters.customer) query = query.eq("customer_status", list.filters.customer);
  if (list.filters.owner) query = query.eq("owner_id", list.filters.owner === "me" ? ctx.userId : list.filters.owner);
  if (list.q) {
    const q = escapeSearch(list.q);
    query = query.or(`quote_number.ilike.%${q}%,title.ilike.%${q}%`);
  }
  const [{ data, count, error }, names, owners] = await Promise.all([
    query.order(list.sort, { ascending: list.direction === "asc" }).range(list.from, list.to),
    memberNameMap(ctx.organization.id),
    memberOptions(ctx.organization.id),
  ]);
  const rows = (data ?? []).map((q) => {
    const v = q.quotation_versions as unknown as { total: number; valid_until: string | null } | null;
    return {
      ...q,
      total: v?.total ?? 0,
      valid_until: v?.valid_until ?? null,
      customer:
        (q.companies as unknown as { name: string } | null)?.name ??
        (q.contacts as unknown as { full_name: string } | null)?.full_name ??
        null,
      version: `v${q.latest_version_no}`,
      owner_name: q.owner_id ? names.get(q.owner_id) : null,
    };
  });
  const sortDirection = list.sort === "quote_number" ? list.direction : undefined;
  const columns = [
    {
      key: "quote_number",
      label: t("number"),
      required: true,
      sort: {
        direction: sortDirection,
        href:
          "/app/quotations" +
          buildQueryString(params, {
            sort: "quote_number",
            dir: sortDirection === "asc" ? "desc" : "asc",
            page: null,
          }),
      },
    },
    { key: "customer", label: tc("company") },
    { key: "version", label: locale === "ar" ? "الإصدار" : "Version" },
    { key: "internal_status", label: t("internalStatus") },
    { key: "customer_status", label: t("customerStatus") },
    { key: "total", label: t("grandTotal"), className: "whitespace-nowrap text-end tabular-nums" },
    { key: "valid_until", label: t("validUntil"), className: "whitespace-nowrap" },
    { key: "owner_name", label: tc("owner") },
  ];
  const filters = [
    {
      key: "internal",
      label: t("internalStatus"),
      options: INTERNAL.map((s) => ({ value: s, label: t(`internal.${s}`) })),
    },
    {
      key: "customer",
      label: t("customerStatus"),
      options: CUSTOMER.map((s) => ({ value: s, label: t(`customer.${s}`) })),
    },
    { key: "owner", label: tc("owner"), options: [{ value: "me", label: tc("you") }, ...owners] },
  ];
  return (
    <>
      <OptimusCommercialHeader
        list
        area="billing"
        title={t("title")}
        actions={
          canWrite(ctx, "quotations.create") ? (
            <Link href="/app/quotations/new" className={buttonClass("primary")}>
              <Plus aria-hidden />
              {t("new")}
            </Link>
          ) : undefined
        }
      />
      {error ? (
        <Card>
          <AdminListToolbar filters={filters} />
          <ErrorState title={locale === "ar" ? "تعذّر تحميل عروض الأسعار" : "Couldn't load quotations"} />
        </Card>
      ) : (
        <OptimusTable
          id="workspace-quotations"
          columns={columns}
          labels={commercialTableLabels(locale, t("emptyTitle"))}
          toolbar={<AdminListToolbar filters={filters} resultCount={count ?? 0} />}
          footer={<AdminListPagination total={count ?? 0} page={list.page} pageSize={list.pageSize} />}
          emptyState={<EmptyState title={t("emptyTitle")} body={t("emptyBody")} />}
          rows={rows.map((q) => ({
            key: q.id,
            cells: {
              quote_number: (
                <Link href={"/app/quotations/" + q.id} className="block min-w-32 hover:underline">
                  <span className="block font-medium">{q.quote_number}</span>
                  <span className="block text-xs break-words text-muted">{q.title}</span>
                </Link>
              ),
              customer: q.customer ?? "-",
              version: q.version,
              internal_status: (
                <StatusBadge
                  status={q.internal_status}
                  label={t(`internal.${q.internal_status}` as "internal.draft")}
                />
              ),
              customer_status: (
                <StatusBadge status={q.customer_status} label={t(`customer.${q.customer_status}` as "customer.sent")} />
              ),
              total: formatCurrency(q.total, q.currency, locale),
              valid_until: formatDate(q.valid_until, locale),
              owner_name: q.owner_name ?? "-",
            },
          }))}
        />
      )}
    </>
  );
}
