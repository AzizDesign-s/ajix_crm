import "server-only";
import { getTranslations } from "next-intl/server";
import type { FormSection } from "@/components/forms/record-form";
import { CURRENCIES } from "@/config/site";
import { applyFieldRules } from "@/features/contacts/form";
import {
  companyOptions,
  contactOptions,
  getCustomFields,
  getPipelines,
  localizedName,
  memberOptions,
} from "@/features/crm/lookups";
import type { WorkspaceContext } from "@/lib/permissions";
import { customFieldSpecs } from "@/lib/validation/custom-fields";

export async function dealFormSections(
  ctx: WorkspaceContext,
  locale: string,
  mode: "create" | "edit",
): Promise<FormSection[]> {
  const t = await getTranslations("deals");
  const tc = await getTranslations("common");
  const orgId = ctx.organization.id;
  const [pipelines, contacts, companies, owners, custom] = await Promise.all([
    getPipelines(orgId),
    contactOptions(orgId),
    companyOptions(orgId),
    memberOptions(orgId),
    getCustomFields(orgId, "deal"),
  ]);
  const sections: FormSection[] = [
    {
      title: tc("details"),
      fields: [
        { name: "name", label: t("name"), required: true, span: 2 },
        {
          name: "pipeline_id",
          label: t("pipeline"),
          type: "select",
          required: true,
          readOnly: mode === "edit",
          options: pipelines.map((p) => ({ value: p.id, label: p.name })),
        },
        {
          name: "stage_id",
          label: t("stage"),
          type: "select",
          required: true,
          readOnly: mode === "edit",
          dependsOn: "pipeline_id",
          groupedOptions: pipelines.flatMap((p) =>
            p.stages
              .filter((s) => s.kind === "open" || mode === "edit")
              .map((s) => ({ value: s.id, label: localizedName(s, locale), group: p.id })),
          ),
        },
        { name: "value", label: tc("value"), type: "currency" },
        {
          name: "currency",
          label: tc("currency"),
          type: "select",
          required: true,
          options: CURRENCIES.map((c) => ({ value: c, label: c })),
        },
        { name: "probability", label: t("probability"), type: "number", min: 0, max: 100, step: "1", hint: "%" },
        { name: "expected_close_date", label: t("expectedClose"), type: "date" },
        { name: "contact_id", label: t("contact"), type: "select", options: contacts },
        { name: "company_id", label: tc("company"), type: "select", options: companies },
        { name: "owner_id", label: tc("owner"), type: "select", options: owners },
        { name: "description", label: tc("description"), type: "textarea", span: 2 },
      ],
    },
  ];
  if (custom.length) sections.push({ title: tc("details"), fields: customFieldSpecs(custom, locale) });
  return applyFieldRules(ctx, "deal", sections);
}
