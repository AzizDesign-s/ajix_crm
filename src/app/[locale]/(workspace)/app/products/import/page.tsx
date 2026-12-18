import { getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/ui/page-header";
import { ImportWizard } from "@/features/imports/import-wizard";
import { requirePermission } from "@/lib/auth/workspace";

export default async function ImportProductsPage() {
  await requirePermission("products.import", { write: true });
  const t = await getTranslations("imports");
  const tn = await getTranslations("nav");
  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader
        title={`${t("title")} · ${tn("products")}`}
        breadcrumbs={[{ label: tn("products"), href: "/app/products" }, { label: t("title") }]}
      />
      <ImportWizard entity="product" doneHref="/app/products" />
    </div>
  );
}
