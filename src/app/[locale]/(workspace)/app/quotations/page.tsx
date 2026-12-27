import { QuotationPreview } from "@/features/quotations/quotation-preview";
import { Plus } from "lucide-react";
import { DeletedRecordsLink, DeletedRecordsView } from "@/features/records/deleted-records-view";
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
import {
  quotationContentVisible,
  quotationPricingEditable,
  quotationTitleEditable,
} from "@/features/quotations/pdf-model";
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
  if (params.view === "deleted") return <DeletedRecordsView ctx={ctx} table="quotations" params={params} />;
  const list = parseListParams(params, {
    sortable: ["created_at", "quote_number", "updated_at"],
    defaultSort: "created_at",
    filters: ["internal", "customer", "owner"],
  });
  const supabase = await createClient();
  const restrictive = !quotationContentVisible(ctx);
  if (restrictive) {
    const safe = await getTranslations("workspaceQuotationSummary");
    const owner = list.filters.owner === "me" ? ctx.userId : list.filters.owner || null;
    const response = await supabase.rpc("workspace_quotation_summary", {
      p_org: ctx.organization.id,
      p_limit: list.pageSize,
      p_offset: list.from,
      p_number: list.q,
      p_internal: list.filters.internal || null,
      p_customer: list.filters.customer || null,
      p_owner: owner,
      p_sort: list.sort,
      p_ascending: list.direction === "asc",
    });
    const result = response.error
      ? null
      : (response.data as {
          total: number;
          rows: {
            id: string;
            quote_number: string;
            internal_status: (typeof INTERNAL)[number];
            customer_status: (typeof CUSTOMER)[number];
            latest_version_no: number;
          }[];
        } | null);
    const filters = [
      {
        key: "internal",
        label: t("internalStatus"),
        options: INTERNAL.map((value) => ({ value, label: t(`internal.${value}`) })),
      },
      {
        key: "customer",
        label: t("customerStatus"),
        options: CUSTOMER.map((value) => ({ value, label: t(`customer.${value}`) })),
      },
    ];
    const toolbar = <AdminListToolbar filters={filters} searchPlaceholder={safe("search")} />;
    return (
      <>
        <OptimusCommercialHeader list area="billing" title={t("title")} description={safe("description")} />
        {!result ? (
          <Card>
            {toolbar}
            <ErrorState title={safe("error")} />
          </Card>
        ) : (
          <OptimusTable
            allowCards
            adjustable
            id="workspace-quotations-summary"
            toolbar={toolbar}
            labels={commercialTableLabels(locale, t("emptyTitle"))}
            columns={[
              { key: "quote_number", label: safe("number"), required: true },
              { key: "version", label: safe("version") },
              { key: "internal", label: t("internalStatus") },
              { key: "customer", label: t("customerStatus") },
            ]}
            rows={result.rows.map((r) => ({
              key: r.id,
              cells: {
                quote_number: r.quote_number,
                version: "v" + r.latest_version_no,
                internal: <StatusBadge status={r.internal_status} label={t(`internal.${r.internal_status}`)} />,
                customer: <StatusBadge status={r.customer_status} label={t(`customer.${r.customer_status}`)} />,
              },
            }))}
            footer={
              result.total > 0 ? (
                <AdminListPagination total={result.total} page={list.page} pageSize={list.pageSize} />
              ) : undefined
            }
          />
        )}
      </>
    );
  }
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
          <>
            <DeletedRecordsLink table="quotations" />
            {canWrite(ctx, "quotations.create") && quotationPricingEditable(ctx) && quotationTitleEditable(ctx) ? (
              <Link href="/app/quotations/new" className={buttonClass("primary")}>
                <Plus aria-hidden />
                {t("new")}
              </Link>
            ) : null}
          </>
        }
      />
      {error ? (
        <Card>
          <AdminListToolbar filters={filters} />
          <ErrorState title={locale === "ar" ? "تعذّر تحميل عروض الأسعار" : "Couldn't load quotations"} />
        </Card>
      ) : (
        <OptimusTable
          allowCards
          adjustable
          id="workspace-quotations"
          columns={columns}
          labels={commercialTableLabels(locale, t("emptyTitle"))}
          toolbar={<AdminListToolbar filters={filters} resultCount={count ?? 0} />}
          footer={<AdminListPagination total={count ?? 0} page={list.page} pageSize={list.pageSize} />}
          emptyState={<EmptyState title={t("emptyTitle")} body={t("emptyBody")} />}
          rows={rows.map((q) => {
            const cells: Record<string, React.ReactNode> = {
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
            };
            return {
              key: q.id,
              cells: {
                ...cells,
                quote_number: (
                  <span className="flex items-start gap-1">
                    <Link href={"/app/quotations/" + q.id} className="block min-w-32 hover:underline">
                      <span className="block font-medium">{q.quote_number}</span>
                      <span className="block text-xs break-words text-muted">{q.title}</span>
                    </Link>
                    <QuotationPreview
                      id={q.id}
                      number={q.quote_number}
                      title={q.title}
                      fields={columns.slice(1).map(({ key, label }) => ({ label, value: cells[key] }))}
                    />
                  </span>
                ),
              },
            };
          })}
        />
      )}
    </>
  );
}
