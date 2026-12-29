import { getTranslations } from "next-intl/server";
import { OptimusCreateFrame } from "@/components/platform/optimus-create-form";
import { Disclosure } from "@/components/ui/disclosure";
import { Breadcrumb } from "@/components/ui/page-header";
import { AutomationTemplateCards } from "@/features/automation/automation-template-cards";
import { CreateBuddy } from "@/features/guide/create-buddy";
import { automationFromTemplate, automationTemplateKey } from "@/features/automation/automation-templates";
import { first, type SearchParams } from "@/lib/list-params";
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
      description={t("intro")}
      breadcrumbs={<Breadcrumb items={[{ label: t("title"), href: "/app/automation" }, { label: t("new") }]} />}
    >
      <AutomationTemplateCards active={template} />
      <AutomationEditor
        key={template ?? "blank"}
        companion={<CreateBuddy title={t("new")} compact />}
        initial={
          template
            ? automationFromTemplate(template, t(`templateNames.${template}`), t(`templateText.${template}`))
            : undefined
        }
      />
      <Disclosure label={t("limits")}>
        <p className="max-w-3xl px-2 text-sm text-muted">{t("loopNote")}</p>
      </Disclosure>
    </OptimusCreateFrame>
  );
}
