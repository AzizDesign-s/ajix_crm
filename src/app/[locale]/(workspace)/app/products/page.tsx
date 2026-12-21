import { WorkspaceDirectoryFrame } from "@/features/crm/workspace-directory-frame";
import { Plus, Upload } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { WorkspaceDirectoryTable } from "@/features/crm/workspace-directory-table";
import type { BulkAction, ColumnSpec } from "@/components/data-table/record-table";
import { buttonClass } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { getProductCategories } from "@/features/crm/lookups";
import { Link } from "@/i18n/navigation";
import { requirePermission } from "@/lib/auth/workspace";
import { escapeSearch, parseListParams, type SearchParams } from "@/lib/list-params";
import { can, canWrite } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";

export async function generateMetadata() {
  const t = await getTranslations("products");
  return { title: t("title") };
}

export default async function ProductsPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const ctx = await requirePermission("products.read");
  const t = await getTranslations("products");
  const tc = await getTranslations("common");
  const list = parseListParams(await searchParams, {
    sortable: ["name", "unit_price", "created_at", "sku"],
    defaultSort: "name",
    defaultDirection: "asc",
    filters: ["type", "status", "category"],
  });
  const supabase = await createClient();
  const categories = await getProductCategories(ctx.organization.id);
  let query = supabase
    .from("products")
    .select("id, item_type, name, sku, unit_price, currency, tax_rate, tax_category, unit, status, category_id", {
      count: "exact",
    })
    .eq("organization_id", ctx.organization.id)
    .is("deleted_at", null);
  if (list.filters.type) query = query.eq("item_type", list.filters.type);
  if (list.filters.status) query = query.eq("status", list.filters.status);
  if (list.filters.category) query = query.eq("category_id", list.filters.category);
  if (list.q) {
    const q = escapeSearch(list.q);
    query = query.or(`name.ilike.%${q}%,sku.ilike.%${q}%,description.ilike.%${q}%`);
  }
  const { data, count } = await query
    .order(list.sort, { ascending: list.direction === "asc", nullsFirst: false })
    .range(list.from, list.to);
  const catName = new Map(categories.map((c) => [c.id, c.name]));
  const rows = (data ?? []).map((p) => ({
    ...p,
    category: p.category_id ? catName.get(p.category_id) : null,
    tax_label: p.tax_category === "standard" ? `${p.tax_rate}%` : t(`tax.${p.tax_category}` as "tax.standard"),
  }));
  const columns: ColumnSpec[] = [
    { key: "name", label: tc("name"), type: "link", href: "/app/products", subKey: "category", sortable: true },
    { key: "sku", label: t("sku"), type: "mono", sortable: true },
    { key: "item_type", label: t("itemType"), type: "badge", labels: { product: t("product"), service: t("service") } },
    { key: "unit_price", label: t("unitPrice"), type: "currency", sortable: true, align: "end" },
    { key: "unit", label: t("unit") },
    { key: "tax_label", label: t("taxCategory") },
    { key: "status", label: tc("status"), type: "status", labels: { active: tc("active"), inactive: tc("inactive") } },
  ];
  const bulk: BulkAction[] = [
    canWrite(ctx, "products.update") && { key: "activate", label: tc("enable") },
    canWrite(ctx, "products.update") && { key: "deactivate", label: tc("disable") },
    canWrite(ctx, "products.delete") && {
      key: "delete",
      label: tc("delete"),
      destructive: true,
      confirm: tc("cannotUndo"),
    },
  ].filter(Boolean) as BulkAction[];
  return (
    <>
      <WorkspaceDirectoryFrame
        kind="products"
        mode="list"
        title={t("title")}
        actions={
          <>
            {canWrite(ctx, "products.import") ? (
              <Link href="/app/products/import" className={buttonClass("outline")}>
                <Upload />
                {tc("import")}
              </Link>
            ) : null}
            {canWrite(ctx, "products.create") ? (
              <Link href="/app/products/new" className={buttonClass("gradient")}>
                <Plus />
                {t("new")}
              </Link>
            ) : null}
          </>
        }
      >
        <Card>
          <WorkspaceDirectoryTable
            entity="products"
            rows={rows}
            columns={columns}
            total={count ?? 0}
            page={list.page}
            pageSize={list.pageSize}
            sort={list.sort}
            direction={list.direction}
            bulkActions={bulk}
            timezone={ctx.organization.timezone}
            exportHref={can(ctx, "products.export") ? "/api/export/products" : undefined}
            filters={[
              {
                key: "type",
                label: t("itemType"),
                options: [
                  { value: "product", label: t("product") },
                  { value: "service", label: t("service") },
                ],
              },
              {
                key: "category",
                label: t("category"),
                options: categories.map((c) => ({ value: c.id, label: c.name })),
              },
              {
                key: "status",
                label: tc("status"),
                options: [
                  { value: "active", label: tc("active") },
                  { value: "inactive", label: tc("inactive") },
                ],
              },
            ]}
            emptyTitle={t("emptyTitle")}
            emptyBody={t("emptyBody")}
          />
        </Card>
      </WorkspaceDirectoryFrame>
    </>
  );
}
