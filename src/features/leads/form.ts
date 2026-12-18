import "server-only";
import { getTranslations } from "next-intl/server";
import type { FormSection } from "@/components/forms/record-form";
import { CURRENCIES, LEAD_PRIORITIES } from "@/config/site";
import {
  getCampaigns,
  getCustomFields,
  getLeadSources,
  getLeadStatuses,
  localizedName,
  memberOptions,
} from "@/features/crm/lookups";
import type { WorkspaceContext } from "@/lib/permissions";
import { canWrite, fieldAccess } from "@/lib/permissions";
import { customFieldSpecs } from "@/lib/validation/custom-fields";

export async function leadFormSections(
  ctx: WorkspaceContext,
  locale: string,
  mode: "create" | "edit",
): Promise<FormSection[]> {
  const t = await getTranslations("leads");
  const tc = await getTranslations("common");
  const tp = await getTranslations("priority");
  const [statuses, sources, campaigns, owners, custom] = await Promise.all([
    getLeadStatuses(ctx.organization.id),
    getLeadSources(ctx.organization.id),
    getCampaigns(ctx.organization.id),
    memberOptions(ctx.organization.id),
    getCustomFields(ctx.organization.id, "lead"),
  ]);
  const ro = (field: string) => fieldAccess(ctx, "lead", field) !== "edit";
  const hidden = (field: string) => fieldAccess(ctx, "lead", field) === "hidden";

  const sections: FormSection[] = [
    {
      title: tc("details"),
      fields: [
        { name: "first_name", label: tc("firstName"), required: true },
        { name: "last_name", label: tc("lastName") },
        { name: "email", label: tc("email"), type: "email" },
        { name: "phone", label: tc("phone"), type: "tel" },
        { name: "whatsapp", label: tc("whatsapp"), type: "tel" },
        { name: "company_name", label: t("companyName") },
        { name: "job_title", label: tc("jobTitle") },
        { name: "website", label: tc("website"), type: "url" },
        { name: "city", label: tc("city") },
        { name: "country", label: tc("country") },
      ],
    },
    {
      title: t("status"),
      fields: [
        {
          name: "status_id",
          label: t("status"),
          type: "select",
          options: statuses
            .filter((s) => s.is_active && s.category !== "converted")
            .map((s) => ({ value: s.id, label: localizedName(s, locale) })),
        },
        {
          name: "source_id",
          label: t("source"),
          type: "select",
          options: sources.filter((s) => s.is_active).map((s) => ({ value: s.id, label: localizedName(s, locale) })),
        },
        {
          name: "campaign_id",
          label: t("campaign"),
          type: "select",
          options: campaigns.map((c) => ({ value: c.id, label: c.name })),
        },
        {
          name: "priority",
          label: tc("priority"),
          type: "select",
          required: true,
          options: LEAD_PRIORITIES.map((p) => ({ value: p, label: tp(p) })),
        },
        { name: "score", label: t("score"), type: "number", min: 0, max: 100, step: "1" },
        { name: "estimated_value", label: t("estimatedValue"), type: "currency" },
        {
          name: "currency",
          label: tc("currency"),
          type: "select",
          required: true,
          options: CURRENCIES.map((c) => ({ value: c, label: c })),
        },
        { name: "next_follow_up_at", label: t("nextFollowUp"), type: "datetime" },
        {
          name: "owner_id",
          label: tc("owner"),
          type: "select",
          options: owners,
          readOnly: mode === "edit" ? !canWrite(ctx, "leads.assign") : !canWrite(ctx, "leads.assign"),
        },
        { name: "description", label: tc("description"), type: "textarea", span: 2 },
      ],
    },
  ];
  if (custom.length) sections.push({ title: tc("details"), fields: customFieldSpecs(custom, locale) });

  return sections.map((s) => ({
    ...s,
    fields: s.fields.filter((f) => !hidden(f.name)).map((f) => ({ ...f, readOnly: f.readOnly || ro(f.name) })),
  }));
}
