import { ImportHistory } from "@/features/imports/import-history";
import { WorkspaceDirectoryFrame } from "@/features/crm/workspace-directory-frame";
import { getTranslations } from "next-intl/server";
import { ImportWizard } from "@/features/imports/import-wizard";
import { requirePermission } from "@/lib/auth/workspace";

export async function generateMetadata() {
  const [t, tn] = await Promise.all([getTranslations("imports"), getTranslations("nav")]);
  return { title: `${t("title")} · ${tn("contacts")}` };
}

export default async function ImportContactsPage() {
  await requirePermission("contacts.import", { write: true });
  const t = await getTranslations("imports");
  const tn = await getTranslations("nav");
  return (
    <div className="mx-auto max-w-4xl">
      <WorkspaceDirectoryFrame
        mode="import"
        title={`${t("title")} · ${tn("contacts")}`}
        breadcrumbs={[{ label: tn("contacts"), href: "/app/contacts" }, { label: t("title") }]}
      >
        <ImportWizard entity="contact" doneHref="/app/contacts" history={<ImportHistory entity="contact" />} />
      </WorkspaceDirectoryFrame>
    </div>
  );
}
