import { WorkspaceDirectoryFrame } from "@/features/crm/workspace-directory-frame";
import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { RecordForm } from "@/components/forms/record-form";
import { AttachmentsPanel } from "@/components/shared/record-panels";
import { memberNameMap } from "@/features/crm/lookups";
import { saveProduct } from "@/features/products/actions";
import { productFormSections } from "@/features/products/form";
import { requirePermission } from "@/lib/auth/workspace";
import { canWrite } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";

export default async function ProductPage({ params }: { params: Promise<{ locale: string; id: string }> }) {
  const { locale, id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const ctx = await requirePermission("products.read");
  const tn = await getTranslations("nav");
  const tc = await getTranslations("common");
  const supabase = await createClient();
  const { data: product } = await supabase
    .from("products")
    .select("*")
    .eq("id", id)
    .is("deleted_at", null)
    .maybeSingle();
  if (!product) notFound();
  const [sections, attachments, names] = await Promise.all([
    productFormSections(ctx, locale),
    supabase
      .from("attachments")
      .select("id, file_name, mime_type, size_bytes, created_at, owner_id")
      .eq("product_id", id)
      .is("deleted_at", null),
    memberNameMap(ctx.organization.id),
  ]);
  const editable = canWrite(ctx, "products.update");
  async function update(values: Record<string, unknown>) {
    "use server";
    return saveProduct(values, id);
  }
  return (
    <div className="mx-auto grid max-w-6xl gap-4 xl:grid-cols-[1fr_340px]">
      <div>
        <WorkspaceDirectoryFrame
          kind="products"
          mode="record"
          title={product.name}
          breadcrumbs={[{ label: tn("products"), href: "/app/products" }, { label: product.name }]}
        >
          <RecordForm
            schema="product"
            sections={sections}
            defaultValues={product}
            action={update}
            submitLabel={tc("saveChanges")}
            readOnly={!editable}
          />
        </WorkspaceDirectoryFrame>
      </div>
      <aside className="xl:pt-16">
        <AttachmentsPanel
          entity="product"
          entityId={id}
          canUpload={editable}
          attachments={(attachments.data ?? []).map((a) => ({
            ...a,
            owner_name: a.owner_id ? (names.get(a.owner_id) ?? null) : null,
          }))}
        />
      </aside>
    </div>
  );
}
