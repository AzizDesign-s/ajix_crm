import { loadRecordCopy, recordCopyDefaults } from "@/features/records/record-copy";
import { Alert } from "@/components/ui/feedback";
import { first, type SearchParams } from "@/lib/list-params";
import { WorkspaceSafeCreate } from "@/features/crm/workspace-safe-create";
import { needsSafeDirectory } from "@/features/crm/workspace-safe-directory-model";
import { WorkspaceDirectoryFrame } from "@/features/crm/workspace-directory-frame";
import { getTranslations } from "next-intl/server";
import { RecordForm } from "@/components/forms/record-form";
import { siteConfig } from "@/config/site";
import { saveProduct } from "@/features/products/actions";
import { productFormSections } from "@/features/products/form";
import { requirePermission } from "@/lib/auth/workspace";

export async function generateMetadata() {
  const t = await getTranslations("products");
  return { title: t("new") };
}

export default async function NewProductPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<SearchParams>;
}) {
  const { locale } = await params;
  const copyId = first((await searchParams).copy);
  const ctx = await requirePermission("products.create", { write: true });
  if (needsSafeDirectory(ctx)) return <WorkspaceSafeCreate ctx={ctx} entity="products" locale={locale} />;
  const t = await getTranslations("products");
  const tn = await getTranslations("nav");
  const tc = await getTranslations("common");
  const sections = await productFormSections(ctx, locale);
  const vat = Number(ctx.settings.tax_settings?.default_rate ?? siteConfig.defaultVatRate);
  const copy = await loadRecordCopy(ctx, "products", copyId);
  async function create(values: Record<string, unknown>) {
    "use server";
    return saveProduct(values);
  }
  return (
    <div>
      <WorkspaceDirectoryFrame
        mode="form"
        buddy
        title={t("new")}
        breadcrumbs={[{ label: tn("products"), href: "/app/products" }, { label: t("new") }]}
      >
        {copy.state === "missing" ? (
          <Alert tone="warning">{(await getTranslations("recordPager"))("copyMissing")}</Alert>
        ) : null}
        {copy.state === "ready" ? <Alert>{(await getTranslations("recordPager"))("copyNote")}</Alert> : null}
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
            ...recordCopyDefaults(sections, copy.values),
          }}
          action={create}
          submitLabel={tc("create")}
          allowCreateAnother
          draftKey={copy.state === "ready" ? undefined : `${ctx.organization.id}:${ctx.userId}:products`}
          redirectTo="/app/products/:id"
          cancelHref="/app/products"
        />
      </WorkspaceDirectoryFrame>
    </div>
  );
}
