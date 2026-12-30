import { ImportHistory } from "@/features/imports/import-history";
import { getTranslations } from "next-intl/server";
import { Breadcrumb } from "@/components/ui/page-header";
import { OptimusCreateFrame } from "@/components/platform/optimus-create-form";
import { ImportWizard } from "@/features/imports/import-wizard";
import { requirePermission } from "@/lib/auth/workspace";

export async function generateMetadata() {
  const t = await getTranslations("leads");
  return { title: t("import") };
}

export default async function ImportLeadsPage() {
  await requirePermission("leads.import", { write: true });
  const t = await getTranslations("leads");
  const tn = await getTranslations("nav");
  return (
    <OptimusCreateFrame
      className="mx-auto max-w-5xl"
      title={t("import")}
      breadcrumbs={<Breadcrumb items={[{ label: tn("leads"), href: "/app/leads" }, { label: t("import") }]} />}
    >
      <ImportWizard entity="lead" doneHref="/app/leads" history={<ImportHistory entity="lead" />} />
    </OptimusCreateFrame>
  );
}
