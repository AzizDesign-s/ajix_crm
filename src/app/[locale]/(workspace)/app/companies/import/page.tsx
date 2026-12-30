import { ImportHistory } from "@/features/imports/import-history";
import { WorkspaceDirectoryFrame } from "@/features/crm/workspace-directory-frame";
import { getTranslations } from "next-intl/server";
import { ImportWizard } from "@/features/imports/import-wizard";
import { requirePermission } from "@/lib/auth/workspace";

export async function generateMetadata() {
  const [t, tn] = await Promise.all([getTranslations("imports"), getTranslations("nav")]);
  return { title: `${t("title")} · ${tn("companies")}` };
}

export default async function ImportCompaniesPage() {
  await requirePermission("companies.import", { write: true });
  const t = await getTranslations("imports");
  const tn = await getTranslations("nav");
  return (
    <div className="mx-auto max-w-4xl">
      <WorkspaceDirectoryFrame
        mode="import"
        title={`${t("title")} · ${tn("companies")}`}
        breadcrumbs={[{ label: tn("companies"), href: "/app/companies" }, { label: t("title") }]}
      >
        <ImportWizard entity="company" doneHref="/app/companies" history={<ImportHistory entity="company" />} />
      </WorkspaceDirectoryFrame>
    </div>
  );
}
