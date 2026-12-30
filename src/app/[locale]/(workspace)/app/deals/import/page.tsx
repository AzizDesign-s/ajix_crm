import { ImportHistory } from "@/features/imports/import-history";
import { WorkspaceDirectoryFrame } from "@/features/crm/workspace-directory-frame";
import { getTranslations } from "next-intl/server";
import { ImportWizard } from "@/features/imports/import-wizard";
import { requirePermission } from "@/lib/auth/workspace";

export async function generateMetadata() {
  const [t, tn] = await Promise.all([getTranslations("imports"), getTranslations("nav")]);
  return { title: `${t("title")} · ${tn("deals")}` };
}

export default async function ImportDealsPage() {
  await requirePermission("deals.import", { write: true });
  const t = await getTranslations("imports");
  const tn = await getTranslations("nav");
  return (
    <div className="mx-auto max-w-4xl">
      <WorkspaceDirectoryFrame
        mode="import"
        title={`${t("title")} · ${tn("deals")}`}
        breadcrumbs={[{ label: tn("deals"), href: "/app/deals" }, { label: t("title") }]}
      >
        <ImportWizard entity="deal" doneHref="/app/deals" history={<ImportHistory entity="deal" />} />
      </WorkspaceDirectoryFrame>
    </div>
  );
}
