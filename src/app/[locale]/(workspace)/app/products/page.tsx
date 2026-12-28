import { readRecordRules, recordRulesToolbar, toSearchParams } from "@/lib/record-rules-server";
import { RecordRulesFilter } from "@/components/data-table/record-rules-filter";
import { priceListAccess } from "@/features/products/price-list-model";
import { mayCreateProductCategory } from "@/features/products/category-model";
import { ProductCategoryManagement } from "@/features/products/category-management";
import { categoryManagementRows } from "@/features/products/category-model";
import { ProductCategoryForm } from "@/features/products/category-form";
import { WorkspaceSafeDirectory } from "@/features/crm/workspace-safe-directory";
import { needsSafeDirectory } from "@/features/crm/workspace-safe-directory-model";
import { recordColumnScope } from "@/components/data-table/record-column-visibility-model";
import { readWorkspaceTableDefaults } from "@/components/data-table/workspace-table-default-read";
import { WorkspaceDirectoryFrame } from "@/features/crm/workspace-directory-frame";
import { Plus, Upload } from "lucide-react";
import { DeletedRecordsLink, DeletedRecordsView } from "@/features/records/deleted-records-view";
import { getTranslations } from "next-intl/server";
import { WorkspaceDirectoryTable } from "@/features/crm/workspace-directory-table";
import type { BulkAction, ColumnSpec } from "@/components/data-table/record-table";
import { buttonClass } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { getProductCategories } from "@/features/crm/lookups";
import { Link } from "@/i18n/navigation";
import { requirePermission } from "@/lib/auth/workspace";
import { parseListParams, type SearchParams } from "@/lib/list-params";
import { can, canWrite, fieldAccess, redactFields } from "@/lib/permissions";
import { workspaceListSearch } from "@/lib/workspace-list-visibility";
import { createClient } from "@/lib/supabase/server";

export async function generateMetadata() {
  const t = await getTranslations("products");
  return { title: t("title") };
}

export default async function ProductsPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const ctx = await requirePermission("products.read");
  const params = await searchParams;
  if (params.view === "deleted") return <DeletedRecordsView ctx={ctx} table="products" params={params} />;
  if (needsSafeDirectory(ctx)) {
    const { projectionPage, layout } = params;
    return <WorkspaceSafeDirectory ctx={ctx} entity="products" page={projectionPage} layout={layout} />;
  }
  const t = await getTranslations("products");
  const priceLists = await getTranslations("workspacePriceLists");
  const tc = await getTranslations("common");
  const list = parseListParams(await searchParams, {
    sortable: ["name", "unit_price", "created_at", "sku"].filter(
      (field) => fieldAccess(ctx, "product", field) !== "hidden",
    ),
    defaultSort: "name",
    defaultDirection: "asc",
    filters: ["type", "status", "category"],
  });
  const url = toSearchParams(await searchParams);
  const rules = await readRecordRules(ctx, "products", url);
  const conditions = await recordRulesToolbar(ctx, "products", url, rules);
  const supabase = await createClient();
  const categories = await getProductCategories(ctx.organization.id);
  const management = mayCreateProductCategory(ctx)
    ? await supabase
        .from("product_categories")
        .select("id,name,archived_at,updated_at")
        .eq("organization_id", ctx.organization.id)
        .order("archived_at", { ascending: true, nullsFirst: true })
        .order("name")
        .limit(501)
    : null;
  const managed = categoryManagementRows.safeParse(management?.error ? null : management?.data);
  let query = supabase
    .from("products")
    .select(
      "id, item_type, name, sku, unit_price, currency, tax_rate, tax_category, unit, status, category_id, created_at",
      {
        count: "exact",
      },
    )
    .eq("organization_id", ctx.organization.id)
    .is("deleted_at", null);
  if (list.filters.type) query = query.eq("item_type", list.filters.type);
  if (list.filters.status) query = query.eq("status", list.filters.status);
  if (list.filters.category) query = query.eq("category_id", list.filters.category);
  if (list.q) {
    const expression = workspaceListSearch(ctx, "product", ["name", "sku", "description"], list.q);
    query = expression ? query.or(expression) : query.is("id", null);
  }
  query = rules.narrow(query);
  const { data, count } = await query
    .order(list.sort, { ascending: list.direction === "asc", nullsFirst: false })
    .range(list.from, list.to);
  const catName = new Map(categories.map((c) => [c.id, c.name]));
  const rows = (data ?? []).map((p) =>
    redactFields(ctx, "product", {
      ...p,
      category: p.category_id ? catName.get(p.category_id) : null,
      tax_label: p.tax_category === "standard" ? `${p.tax_rate}%` : t(`tax.${p.tax_category}` as "tax.standard"),
    }),
  );
  const columns: ColumnSpec[] = [
    { key: "name", label: tc("name"), type: "link", href: "/app/products", subKey: "category", sortable: true },
    { key: "sku", label: t("sku"), type: "mono", sortable: true },
    { key: "item_type", label: t("itemType"), type: "badge", labels: { product: t("product"), service: t("service") } },
    {
      key: "unit_price",
      label: t("unitPrice"),
      type: "currency",
      sortable: fieldAccess(ctx, "product", "unit_price") !== "hidden",
      align: "end",
    },
    { key: "unit", label: t("unit") },
    { key: "tax_label", label: t("taxCategory") },
    { key: "status", label: tc("status"), type: "status", labels: { active: tc("active"), inactive: tc("inactive") } },
  ];
  const defaults = await readWorkspaceTableDefaults(supabase, ctx, "products");
  const bulk: BulkAction[] = [
    canWrite(ctx, "products.update") && { key: "activate", label: tc("enable") },
    canWrite(ctx, "products.update") && { key: "deactivate", label: tc("disable") },
    canWrite(ctx, "products.delete") && {
      key: "delete",
      label: tc("delete"),
      destructive: true,
      confirm: (await getTranslations("confirmActions"))("record.body"),
    },
  ].filter(Boolean) as BulkAction[];
  return (
    <>
      <WorkspaceDirectoryFrame
        mode="list"
        title={t("title")}
        actions={
          <>
            <DeletedRecordsLink table="products" />
            {priceListAccess(ctx).view ? (
              <Link href="/app/products/price-lists" className={buttonClass("outline")}>
                {priceLists("title")}
              </Link>
            ) : null}
            {canWrite(ctx, "products.import") ? (
              <Link href="/app/products/import" className={buttonClass("outline")}>
                <Upload />
                {tc("import")}
              </Link>
            ) : null}
            {canWrite(ctx, "products.create") ? (
              <Link href="/app/products/new" className={buttonClass()}>
                <Plus />
                {t("new")}
              </Link>
            ) : null}
          </>
        }
      >
        <Card>
          <WorkspaceDirectoryTable
            columnScope={recordColumnScope("products", ctx.organization.id, ctx.userId)}
            workspaceDefaults={defaults}
            quickEdit={canWrite(ctx, "products.update")}
            entity="products"
            rows={rows}
            columns={columns}
            total={count ?? 0}
            page={list.page}
            pageSize={list.pageSize}
            sort={list.sort}
            timelineFields={
              fieldAccess(ctx, "product", "created_at") !== "hidden"
                ? [{ key: "created_at", label: tc("createdAt") }]
                : undefined
            }
            direction={list.direction}
            bulkActions={bulk}
            timezone={ctx.organization.timezone}
            filterGroups={conditions.filterGroups}
            moreFilters={<RecordRulesFilter {...conditions.panel} />}
            exportHref={rules.ok && can(ctx, "products.export") ? "/api/export/products" : undefined}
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
        {mayCreateProductCategory(ctx) ? (
          <div className="grid min-w-0 items-start gap-4 lg:grid-cols-2">
            <ProductCategoryForm />
            <ProductCategoryManagement rows={managed.success ? managed.data : null} />
          </div>
        ) : null}
      </WorkspaceDirectoryFrame>
    </>
  );
}
