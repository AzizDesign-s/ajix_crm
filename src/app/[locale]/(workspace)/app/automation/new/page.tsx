import { getTranslations } from "next-intl/server";
import { Workflow } from "lucide-react";
import { OptimusCreateFrame } from "@/components/platform/optimus-create-form";
import { buttonClass } from "@/components/ui/button";
import {
  automationFromTemplate,
  automationTemplateKey,
  automationTemplates,
  type AutomationTemplate,
} from "@/features/automation/automation-templates";
import { first, type SearchParams } from "@/lib/list-params";
import { Link } from "@/i18n/navigation";
import { AutomationEditor } from "../editor";

export async function generateMetadata() {
  const t = await getTranslations("automation");
  return { title: t("new") };
}

export default async function NewAutomationPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const template = automationTemplateKey(first((await searchParams).template));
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
      <nav aria-label={t("templates")} className="flex flex-wrap items-center gap-2">
        <span className="text-sm text-muted">{t("templates")}</span>
        {(Object.keys(automationTemplates) as AutomationTemplate[]).map((key) => (
          <Link
            key={key}
            href={"/app/automation/new?template=" + key}
            aria-current={key === template ? "page" : undefined}
            className={buttonClass(key === template ? "primary" : "outline", "sm")}
          >
            {t(`templateNames.${key}`)}
          </Link>
        ))}
      </nav>
      <AutomationEditor
        key={template ?? "blank"}
        initial={
          template
            ? automationFromTemplate(template, t(`templateNames.${template}`), t(`templateText.${template}`))
            : undefined
        }
      />
    </OptimusCreateFrame>
  );
}
