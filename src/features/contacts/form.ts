import "server-only";
import { secondaryMethodAccess } from "./secondary-methods";
import { companyAddressAccess } from "./company-addresses-model";
import { getTranslations } from "next-intl/server";
import type { FormSection } from "@/components/forms/record-form";
import { companyOptions, getCustomFields, assignableOptions } from "@/features/crm/lookups";
import { withRecordLayout } from "@/features/customization/record-layout-read";
import { can, fieldAccess, hasModule, type WorkspaceContext } from "@/lib/permissions";
import { customFieldSpecs } from "@/lib/validation/custom-fields";

function applyFieldRules(ctx: WorkspaceContext, entity: string, sections: FormSection[]) {
  return sections.map((s) => ({
    ...s,
    fields: s.fields
      .filter((f) => fieldAccess(ctx, entity, f.name) !== "hidden")
      .map((f) => ({ ...f, readOnly: f.readOnly || fieldAccess(ctx, entity, f.name) !== "edit" })),
  }));
}

export async function contactFormSections(
  ctx: WorkspaceContext,
  locale: string,
  includeCustom = true,
  currentCompanyId?: string | null,
  historical = true,
  arranged = true,
): Promise<FormSection[]> {
  const t = await getTranslations("contacts");
  const tc = await getTranslations("common");
  const [companies, owners, custom] = await Promise.all([
    companyOptions(ctx.organization.id, currentCompanyId, historical),
    assignableOptions(ctx, historical ? "contacts.update" : "contacts.create"),
    includeCustom && hasModule(ctx, "customization")
      ? getCustomFields(ctx.organization.id, "contact")
      : Promise.resolve([]),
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
  if (custom.length)
    sections.push({
      title: tc("details"),
      fields: customFieldSpecs(
        custom.filter(
          (d) =>
            fieldAccess(ctx, "contact", "custom_fields") === "edit" &&
            [d.key, "custom_field." + d.key, "custom_fields." + d.key].every(
              (k) => fieldAccess(ctx, "contact", k) === "edit",
            ),
        ),
        locale,
      ),
    });
  const visible: FormSection[] = applyFieldRules(ctx, "contact", sections);
  const secondary: FormSection["fields"] = [];
  const emailAccess = secondaryMethodAccess(ctx, "email"),
    phoneAccess = secondaryMethodAccess(ctx, "phone");
  if (emailAccess !== "hidden")
    secondary.push({
      name: "extra_emails",
      label: t("additionalEmails"),
      type: "textarea",
      hint: t("secondaryEmailHint"),
      readOnly: emailAccess === "read",
    });
  if (phoneAccess !== "hidden")
    secondary.push({
      name: "extra_phones",
      label: t("additionalPhones"),
      type: "textarea",
      hint: t("secondaryPhoneHint"),
      readOnly: phoneAccess === "read",
    });
  if (secondary.length) visible.push({ title: t("secondaryMethods"), fields: secondary });
  return arranged ? withRecordLayout(ctx, "contact", locale, visible) : visible;
}

export async function companyFormSections(
  ctx: WorkspaceContext,
  locale: string,
  includeCustom = true,
  includeAddresses = true,
  arranged = true,
): Promise<FormSection[]> {
  const t = await getTranslations("companies");
  const tc = await getTranslations("common");
  const ta = await getTranslations("workspaceCompanyAddresses");
  const access = companyAddressAccess(ctx);
  const [owners, custom] = await Promise.all([
    assignableOptions(ctx, can(ctx, "companies.update") ? "companies.update" : "companies.create"),
    includeCustom && hasModule(ctx, "customization")
      ? getCustomFields(ctx.organization.id, "company")
      : Promise.resolve([]),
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

        { name: "owner_id", label: tc("owner"), type: "select", options: owners },
        { name: "description", label: tc("description"), type: "textarea", span: 2 },
      ],
    },
  ];
  if (includeAddresses && access !== "hidden") {
    const readOnly = access !== "edit";
    sections.push({
      title: ta("primary"),
      fields: [
        { name: "address", label: tc("address"), span: 2, readOnly },
        { name: "city", label: tc("city"), readOnly },
        { name: "country", label: tc("country"), readOnly },
      ],
    });
    for (const kind of ["billing", "shipping"] as const)
      sections.push({
        title: ta(kind),
        fields: [
          { name: kind + "_address", label: tc("address"), span: 2, readOnly },
          { name: kind + "_city", label: tc("city"), readOnly },
          { name: kind + "_country", label: tc("country"), readOnly },
        ],
      });
  }
  if (custom.length)
    sections.push({
      title: tc("details"),
      fields: customFieldSpecs(
        custom.filter(
          (d) =>
            fieldAccess(ctx, "company", "custom_fields") === "edit" &&
            [d.key, "custom_field." + d.key, "custom_fields." + d.key].every(
              (k) => fieldAccess(ctx, "company", k) === "edit",
            ),
        ),
        locale,
      ),
    });
  const allowed = applyFieldRules(ctx, "company", sections);
  return arranged ? withRecordLayout(ctx, "company", locale, allowed) : allowed;
}

export { applyFieldRules };
