import { getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/ui/page-header";
import { AutomationEditor } from "../editor";

export async function generateMetadata() {
  const t = await getTranslations("automation");
  return { title: t("new") };
}

export default async function NewAutomationPage() {
  const t = await getTranslations("automation");
  return (
    <>
      <PageHeader
        title={t("new")}
        breadcrumbs={[{ label: t("title"), href: "/app/automation" }, { label: t("new") }]}
      />
      <AutomationEditor />
    </>
  );
}
