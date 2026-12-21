import { getTranslations } from "next-intl/server";
import { Workflow } from "lucide-react";
import { OptimusCreateFrame } from "@/components/platform/optimus-create-form";
import { Link } from "@/i18n/navigation";
import { AutomationEditor } from "../editor";

export async function generateMetadata() {
  const t = await getTranslations("automation");
  return { title: t("new") };
}

export default async function NewAutomationPage() {
  const t = await getTranslations("automation");
  return (
    <OptimusCreateFrame
      title={t("new")}
      icon={<Workflow />}
      description={t("loopNote")}
      breadcrumbs={
        <Link href="/app/automation" className="text-sm text-primary hover:underline">
          {t("title")}
        </Link>
      }
    >
      <AutomationEditor />
    </OptimusCreateFrame>
  );
}
