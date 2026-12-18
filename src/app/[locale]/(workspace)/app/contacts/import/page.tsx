import { getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/ui/page-header";
import { ImportWizard } from "@/features/imports/import-wizard";
import { requirePermission } from "@/lib/auth/workspace";

export default async function ImportContactsPage() {
  await requirePermission("contacts.import", { write: true });
  const t = await getTranslations("imports");
  const tn = await getTranslations("nav");
  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader
        title={`${t("title")} · ${tn("contacts")}`}
        breadcrumbs={[{ label: tn("contacts"), href: "/app/contacts" }, { label: t("title") }]}
      />
      <ImportWizard entity="contact" doneHref="/app/contacts" />
    </div>
  );
}
