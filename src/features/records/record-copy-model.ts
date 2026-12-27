export type CopyTable = "leads" | "contacts" | "companies" | "deals" | "products";
/** Names of people, contact details and unique codes are left out so a copy never becomes a silent duplicate. */
export const RECORD_COPY_FIELDS: Record<CopyTable, { entity: string; fields: string[]; named: boolean }> = {
  leads: {
    entity: "lead",
    named: false,
    fields: [
      "company_name",
      "job_title",
      "website",
      "city",
      "country",
      "source_id",
      "campaign_id",
      "priority",
      "estimated_value",
      "currency",
      "owner_id",
      "description",
      "custom_fields",
    ],
  },
  contacts: {
    entity: "contact",
    named: false,
    fields: ["job_title", "department", "company_id", "preferred_channel", "owner_id", "custom_fields"],
  },
  companies: {
    entity: "company",
    named: true,
    fields: ["industry", "segment", "size_range", "owner_id", "description"],
  },
  deals: {
    entity: "deal",
    named: true,
    fields: [
      "pipeline_id",
      "stage_id",
      "value",
      "currency",
      "probability",
      "contact_id",
      "company_id",
      "owner_id",
      "description",
      "custom_fields",
    ],
  },
  products: {
    entity: "product",
    named: true,
    fields: [
      "item_type",
      "category_id",
      "unit_price",
      "currency",
      "tax_category",
      "tax_rate",
      "unit",
      "max_discount_percent",
      "status",
      "description",
      "custom_fields",
    ],
  },
};

type Field = {
  name: string;
  options?: { value: string }[];
  groupedOptions?: { value: string; group: string }[];
  dependsOn?: string;
};
/** Keeps only values the new form offers; a choice that is no longer available is left at its default. */
export function copyableValues(fields: readonly Field[], values: Record<string, unknown>) {
  const kept: Record<string, unknown> = {};
  for (const field of fields) {
    const value = values[field.name];
    if (field.name.startsWith("custom_fields.") || value === null || value === undefined || value === "") continue;
    const options = field.dependsOn
      ? field.groupedOptions?.filter((option) => option.group === String(values[field.dependsOn!] ?? ""))
      : field.options;
    if (options && !options.some((option) => option.value === String(value))) continue;
    kept[field.name] = value;
  }
  if (values.custom_fields && typeof values.custom_fields === "object") kept.custom_fields = values.custom_fields;
  return kept;
}
