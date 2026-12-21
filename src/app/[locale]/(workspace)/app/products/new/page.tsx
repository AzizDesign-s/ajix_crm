import { WorkspaceDirectoryFrame } from "@/features/crm/workspace-directory-frame";
import { getTranslations } from "next-intl/server";
import { RecordForm } from "@/components/forms/record-form";
import { siteConfig } from "@/config/site";
import { saveProduct } from "@/features/products/actions";
import { productFormSections } from "@/features/products/form";
import { requirePermission } from "@/lib/auth/workspace";

export default async function NewProductPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const ctx = await requirePermission("products.create", { write: true });
  const t = await getTranslations("products");
  const tn = await getTranslations("nav");
  const tc = await getTranslations("common");
  const sections = await productFormSections(ctx, locale);
  const vat = Number(ctx.settings.tax_settings?.default_rate ?? siteConfig.defaultVatRate);
  async function create(values: Record<string, unknown>) {
    "use server";
    return saveProduct(values);
  }
  return (
    <div className="mx-auto max-w-4xl">
      <WorkspaceDirectoryFrame
        kind="products"
        mode="form"
        title={t("new")}
        breadcrumbs={[{ label: tn("products"), href: "/app/products" }, { label: t("new") }]}
      >
        <RecordForm
          schema="product"
          sections={sections}
          defaultValues={{
            item_type: "service",
            currency: ctx.organization.currency,
            tax_category: "standard",
            tax_rate: vat,
            unit: "unit",
            status: "active",
          }}
          action={create}
          submitLabel={tc("create")}
          redirectTo="/app/products/:id"
          cancelHref="/app/products"
        />
      </WorkspaceDirectoryFrame>
    </div>
  );
}
