import "server-only";
import { getTranslations } from "next-intl/server";
import type { FormSection } from "@/components/forms/record-form";
import { companyOptions, getCustomFields, memberOptions } from "@/features/crm/lookups";
import { fieldAccess, type WorkspaceContext } from "@/lib/permissions";
import { customFieldSpecs } from "@/lib/validation/custom-fields";

function applyFieldRules(ctx: WorkspaceContext, entity: string, sections: FormSection[]) {
  return sections.map((s) => ({
    ...s,
    fields: s.fields
      .filter((f) => fieldAccess(ctx, entity, f.name) !== "hidden")
      .map((f) => ({ ...f, readOnly: f.readOnly || fieldAccess(ctx, entity, f.name) !== "edit" })),
  }));
}

export async function contactFormSections(ctx: WorkspaceContext, locale: string): Promise<FormSection[]> {
  const t = await getTranslations("contacts");
  const tc = await getTranslations("common");
  const [companies, owners, custom] = await Promise.all([
    companyOptions(ctx.organization.id),
    memberOptions(ctx.organization.id),
    getCustomFields(ctx.organization.id, "contact"),
  ]);
  const sections: FormSection[] = [
    {
      title: tc("details"),
      fields: [
        { name: "first_name", label: tc("firstName"), required: true },
        { name: "last_name", label: tc("lastName") },
        { name: "email", label: tc("email"), type: "email" },
        { name: "phone", label: tc("phone"), type: "tel" },
        { name: "whatsapp", label: tc("whatsapp"), type: "tel" },
        { name: "job_title", label: tc("jobTitle") },
        { name: "department", label: t("department") },
        { name: "company_id", label: tc("company"), type: "select", options: companies },
        { name: "extra_emails", label: t("additionalEmails"), hint: "a@x.com, b@y.com" },
        { name: "extra_phones", label: t("additionalPhones"), hint: "+971 4 …, +971 50 …" },
        {
          name: "preferred_channel",
          label: t("preferredChannel"),
          type: "select",
          options: [
            { value: "email", label: tc("email") },
            { value: "phone", label: tc("phone") },
            { value: "whatsapp", label: tc("whatsapp") },
            { value: "none", label: tc("none") },
          ],
        },
        { name: "owner_id", label: tc("owner"), type: "select", options: owners },
        { name: "do_not_contact", label: t("doNotContact"), type: "checkbox", span: 2 },
      ],
    },
  ];
  if (custom.length) sections.push({ title: tc("details"), fields: customFieldSpecs(custom, locale) });
  return applyFieldRules(ctx, "contact", sections);
}

export async function companyFormSections(ctx: WorkspaceContext, locale: string): Promise<FormSection[]> {
  const t = await getTranslations("companies");
  const tc = await getTranslations("common");
  const [owners, custom] = await Promise.all([
    memberOptions(ctx.organization.id),
    getCustomFields(ctx.organization.id, "company"),
  ]);
  const sizes = ["1-10", "11-50", "51-200", "201-500", "501-1000", "1000+"].map((s) => ({ value: s, label: s }));
  const sections: FormSection[] = [
    {
      title: tc("details"),
      fields: [
        { name: "name", label: tc("name"), required: true },
        { name: "legal_name", label: t("legalName") },
        { name: "industry", label: t("industry") },
        { name: "segment", label: t("segment") },
        { name: "website", label: tc("website"), type: "url" },
        { name: "email", label: tc("email"), type: "email" },
        { name: "phone", label: tc("phone"), type: "tel" },
        { name: "size_range", label: t("size"), type: "select", options: sizes },
        { name: "annual_revenue", label: t("annualRevenue"), type: "currency", currency: ctx.organization.currency },
        { name: "tax_registration_number", label: t("trn") },
        { name: "address", label: tc("address"), span: 2 },
        { name: "city", label: tc("city") },
        { name: "country", label: tc("country") },
        { name: "owner_id", label: tc("owner"), type: "select", options: owners },
        { name: "description", label: tc("description"), type: "textarea", span: 2 },
      ],
    },
  ];
  if (custom.length) sections.push({ title: tc("details"), fields: customFieldSpecs(custom, locale) });
  return applyFieldRules(ctx, "company", sections);
}

export { applyFieldRules };
