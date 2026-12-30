import { RecordPager } from "@/components/shared/record-pager";
import { recordColumnScope } from "@/components/data-table/record-column-visibility-model";
import { WorkspaceRecordFavorite } from "@/components/shared/workspace-record-favorite";
import { recordRecentlyViewed } from "@/features/shell/actions";
import { WorkspaceSafeDirectory } from "@/features/crm/workspace-safe-directory";
import { needsSafeDirectory } from "@/features/crm/workspace-safe-directory-model";
import { WorkspaceDirectoryFrame } from "@/features/crm/workspace-directory-frame";
import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { RecordForm } from "@/components/forms/record-form";
import { AttachmentsPanel } from "@/components/shared/record-panels";
import { ProductImageGallery } from "@/features/products/product-image-gallery";
import { memberNameMap } from "@/features/crm/lookups";
import { workspaceEditRevision } from "@/features/records/workspace-record-revision";
import { saveProduct } from "@/features/products/actions";
import { mayReadProductCost } from "@/features/products/workspace-product-cost-permissions";
import { WorkspaceProductCost } from "@/features/products/workspace-product-cost";
import { productFormSections } from "@/features/products/form";
import { requirePermission } from "@/lib/auth/workspace";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { DescriptionList } from "@/components/ui/page-header";
import { RecordSummary } from "@/features/records/record-summary";
import { recordMetaItems } from "@/features/records/record-meta";
import { canActOnRecord, canWrite, fieldAccess, redactFields } from "@/lib/permissions";
import { formatCurrency } from "@/lib/utils";
import { createClient } from "@/lib/supabase/server";

export async function generateMetadata() {
  const t = await getTranslations("nav");
  return { title: t("products") };
}

export default async function ProductPage({ params }: { params: Promise<{ locale: string; id: string }> }) {
  const { locale, id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const ctx = await requirePermission("products.read");
  const cost = mayReadProductCost(ctx) ? <WorkspaceProductCost id={id} ctx={ctx} /> : null;
  if (needsSafeDirectory(ctx)) {
    return (
      <>
        <WorkspaceSafeDirectory ctx={ctx} entity="products" id={id} />
        {cost ? <div className="mx-auto mt-4 max-w-6xl">{cost}</div> : null}
      </>
    );
  }
  const tn = await getTranslations("nav");
  const tc = await getTranslations("common");
  const tq = await getTranslations("quickEdit");
  const supabase = await createClient();
  const { data: product } = await supabase
    .from("products")
    .select("*")
    .eq("id", id)
    .eq("organization_id", ctx.organization.id)
    .is("deleted_at", null)
    .maybeSingle();
  if (!product) notFound();
  const loadedRevision = workspaceEditRevision.safeParse(product.updated_at);
  if (!loadedRevision.success) notFound();
  const expectedUpdatedAt = loadedRevision.data;
  void recordRecentlyViewed("product", id);
  const [sections, attachments, names] = await Promise.all([
    productFormSections(ctx, locale),
    supabase
      .from("attachments")
      .select("id, file_name, mime_type, size_bytes, created_at, owner_id")
      .eq("product_id", id)
      .eq("organization_id", ctx.organization.id)
      .is("deleted_at", null)
      .order("created_at", { ascending: false })
      .order("id"),
    memberNameMap(ctx.organization.id),
  ]);
  const editable = canWrite(ctx, "products.update") && canActOnRecord(ctx, "products.update", product.owner_id, true);
  async function update(values: Record<string, unknown>) {
    "use server";
    return saveProduct(values, id, expectedUpdatedAt);
  }
  return (
    <div className="mx-auto grid max-w-6xl min-w-0 grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1fr)_340px]">
      <div className="min-w-0">
        <WorkspaceDirectoryFrame
          mode="record"
          actions={
            <>
              <RecordPager
                table="products"
                id={id}
                scope={recordColumnScope("products", ctx.organization.id, ctx.userId)}
                canDuplicate={canWrite(ctx, "products.create")}
              />
              <WorkspaceRecordFavorite kind="product" id={id} />
            </>
          }
          title={product.name}
          breadcrumbs={[{ label: tn("products"), href: "/app/products" }, { label: product.name }]}
        >
          <RecordSummary
            table="products"
            id={id}
            name={product.name}
            canEdit={editable}
            items={[
              ...(fieldAccess(ctx, "product", "unit_price") !== "hidden"
                ? [
                    {
                      label: tq("field.unit_price"),
                      value: formatCurrency(product.unit_price, product.currency, locale),
                    },
                  ]
                : []),
              ...(fieldAccess(ctx, "product", "unit") !== "hidden"
                ? [{ label: tq("field.unit"), value: product.unit }]
                : []),
              ...(fieldAccess(ctx, "product", "status") !== "hidden"
                ? [{ label: tc("status"), value: tc(product.status as "active") }]
                : []),
            ]}
          />
          <RecordForm
            // A quick edit changes the record version; the form must not keep older values.
            key={expectedUpdatedAt}
            schema="product"
            sections={sections}
            defaultValues={redactFields(ctx, "product", product)}
            action={update}
            submitLabel={tc("saveChanges")}
            readOnly={!editable}
          />
        </WorkspaceDirectoryFrame>
        {cost ? <div className="mt-4">{cost}</div> : null}
      </div>
      <aside className="min-w-0 space-y-4 xl:pt-16">
        <Card>
          <CardHeader title={tc("details")} />
          <CardBody>
            <DescriptionList
              columns={1}
              items={recordMetaItems(product, {
                visible: (field) => fieldAccess(ctx, "product", field) !== "hidden",
                names,
                label: tc,
                locale,
                timezone: ctx.organization.timezone,
              })}
            />
          </CardBody>
        </Card>
        <ProductImageGallery attachments={attachments.error ? null : (attachments.data ?? [])} />
        {!attachments.error ? (
          <AttachmentsPanel
            workspaceId={ctx.organization.id}
            entity="product"
            entityId={id}
            canUpload={editable}
            attachments={(attachments.data ?? []).map((a) => ({
              ...a,
              owner_name: a.owner_id ? (names.get(a.owner_id) ?? null) : null,
            }))}
          />
        ) : null}
      </aside>
    </div>
  );
}
