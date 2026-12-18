import { Plus } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { EntityTable } from "@/components/data-table/entity-table";
import type { ColumnSpec } from "@/components/data-table/record-table";
import { buttonClass } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { memberNameMap, memberOptions } from "@/features/crm/lookups";
import { Link } from "@/i18n/navigation";
import { requirePermission } from "@/lib/auth/workspace";
import { escapeSearch, parseListParams, type SearchParams } from "@/lib/list-params";
import { canWrite } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";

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
  const list = parseListParams(await searchParams, {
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
  const [{ data, count }, names, owners] = await Promise.all([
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
  const columns: ColumnSpec[] = [
    { key: "quote_number", label: t("number"), type: "link", href: "/app/quotations", subKey: "title", sortable: true },
    { key: "customer", label: tc("company") },
    { key: "version", label: "v", hideOnMobile: true },
    {
      key: "internal_status",
      label: t("internalStatus"),
      type: "status",
      labels: Object.fromEntries(INTERNAL.map((s) => [s, t(`internal.${s}`)])),
    },
    {
      key: "customer_status",
      label: t("customerStatus"),
      type: "status",
      labels: Object.fromEntries(CUSTOMER.map((s) => [s, t(`customer.${s}`)])),
    },
    { key: "total", label: t("grandTotal"), type: "currency", align: "end" },
    { key: "valid_until", label: t("validUntil"), type: "date", hideOnMobile: true },
    { key: "owner_name", label: tc("owner"), type: "user" },
  ];
  return (
    <>
      <PageHeader
        title={t("title")}
        actions={
          canWrite(ctx, "quotations.create") ? (
            <Link href="/app/quotations/new" className={buttonClass("primary")}>
              <Plus />
              {t("new")}
            </Link>
          ) : undefined
        }
      />
      <Card>
        <EntityTable
          entity="none"
          rows={rows}
          columns={columns}
          total={count ?? 0}
          page={list.page}
          pageSize={list.pageSize}
          sort={list.sort}
          direction={list.direction}
          timezone={ctx.organization.timezone}
          filters={[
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
          ]}
          emptyTitle={t("emptyTitle")}
          emptyBody={t("emptyBody")}
        />
      </Card>
    </>
  );
}
