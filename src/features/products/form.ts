import "server-only";
import { getTranslations } from "next-intl/server";
import type { FormSection } from "@/components/forms/record-form";
import { CURRENCIES, TAX_CATEGORIES } from "@/config/site";
import { applyFieldRules } from "@/features/contacts/form";
import { getCustomFields, getProductCategories } from "@/features/crm/lookups";
import { withRecordLayout } from "@/features/customization/record-layout-read";
import type { WorkspaceContext } from "@/lib/permissions";
import { customFieldSpecs } from "@/lib/validation/custom-fields";

export async function productFormSections(
  ctx: WorkspaceContext,
  locale: string,
  arranged = true,
): Promise<FormSection[]> {
  const t = await getTranslations("products");
  const tc = await getTranslations("common");
  const [categories, custom] = await Promise.all([
    getProductCategories(ctx.organization.id),
    getCustomFields(ctx.organization.id, "product"),
  ]);
  const sections: FormSection[] = [
    {
      title: tc("details"),
      fields: [
        {
          name: "item_type",
          label: t("itemType"),
          type: "select",
          required: true,
          options: [
            { value: "product", label: t("product") },
            { value: "service", label: t("service") },
          ],
        },
        { name: "name", label: tc("name"), required: true },
        { name: "sku", label: t("sku") },
        {
          name: "category_id",
          label: t("category"),
          type: "select",
          options: categories.map((c) => ({ value: c.id, label: c.name })),
        },
        { name: "unit_price", label: t("unitPrice"), type: "currency", required: true },
        {
          name: "currency",
          label: tc("currency"),
          type: "select",
          required: true,
          options: CURRENCIES.map((c) => ({ value: c, label: c })),
        },
        {
          name: "tax_category",
          label: t("taxCategory"),
          type: "select",
          required: true,
          options: TAX_CATEGORIES.map((c) => ({ value: c, label: t(`tax.${c}`) })),
        },
        {
          name: "tax_rate",
          label: t("taxRate"),
          type: "number",
          min: 0,
          max: 100,
          step: "0.01",
          showWhen: { field: "tax_category", in: ["standard"] },
        },
        { name: "unit", label: t("unit"), required: true, hint: "unit, hour, sqm, project…" },
        { name: "max_discount_percent", label: t("maxDiscount"), type: "number", min: 0, max: 100, step: "0.01" },
        {
          name: "status",
          label: tc("status"),
          type: "select",
          required: true,
          options: [
            { value: "active", label: tc("active") },
            { value: "inactive", label: tc("inactive") },
          ],
        },
        { name: "description", label: tc("description"), type: "textarea", span: 2 },
      ],
    },
  ];
  if (custom.length) sections.push({ title: tc("details"), fields: customFieldSpecs(custom, locale) });
  const allowed = applyFieldRules(ctx, "product", sections);
  return arranged ? withRecordLayout(ctx, "product", locale, allowed) : allowed;
}
