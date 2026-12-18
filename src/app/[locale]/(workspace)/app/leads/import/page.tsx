import { getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/ui/page-header";
import { ImportWizard } from "@/features/imports/import-wizard";
import { requirePermission } from "@/lib/auth/workspace";

export default async function ImportLeadsPage() {
  await requirePermission("leads.import", { write: true });
  const t = await getTranslations("leads");
  const tn = await getTranslations("nav");
  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader
        title={t("import")}
        breadcrumbs={[{ label: tn("leads"), href: "/app/leads" }, { label: t("import") }]}
      />
      <ImportWizard entity="lead" doneHref="/app/leads" />
    </div>
  );
}
