import type { FieldSpec } from "@/components/forms/record-form";
import type { CustomFieldDef } from "@/features/crm/lookups";

/** Converts custom field definitions into form field specs. */
export function customFieldSpecs(defs: CustomFieldDef[], locale: string): FieldSpec[] {
  return defs.map((d) => {
    const label = locale === "ar" && d.label_ar ? d.label_ar : d.label;
    const base = { name: `custom_fields.${d.key}`, label, required: d.is_required };
    switch (d.field_type) {
      case "textarea":
        return { ...base, type: "textarea", span: 2 };
      case "number":
        return { ...base, type: "number" };
      case "currency":
        return { ...base, type: "currency" };
      case "date":
        return { ...base, type: "date" };
      case "boolean":
        return { ...base, type: "checkbox" };
      case "select":
      case "multiselect":
        return { ...base, type: "select", options: (d.options ?? []).map((o) => ({ value: o, label: o })) };
      case "email":
        return { ...base, type: "email" };
      case "phone":
        return { ...base, type: "tel" };
      case "url":
        return { ...base, type: "url" };
      default:
        return { ...base, type: "text" };
    }
  });
}

/**
 * Validates submitted custom field values against active definitions. Unknown
 * keys are dropped; values are coerced to the declared type.
 */
export function validateCustomFields(
  defs: CustomFieldDef[],
  input: Record<string, unknown> | undefined,
  existing: Record<string, unknown> = {},
): { values: Record<string, unknown>; errors: Record<string, string> } {
  const values: Record<string, unknown> = { ...existing };
  const errors: Record<string, string> = {};
  for (const d of defs) {
    const raw = input?.[d.key];
    const empty = raw === undefined || raw === null || raw === "";
    if (empty) {
      if (d.is_required) errors[`custom_fields.${d.key}`] = "This field is required";
      delete values[d.key];
      continue;
    }
    const s = String(raw).trim();
    switch (d.field_type) {
      case "number":
      case "currency": {
        const n = Number(s);
        if (!Number.isFinite(n)) errors[`custom_fields.${d.key}`] = "Enter a valid number";
        else values[d.key] = n;
        break;
      }
      case "boolean":
        values[d.key] = raw === true || s === "true" || s === "on";
        break;
      case "date":
        if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) errors[`custom_fields.${d.key}`] = "Enter a valid date";
        else values[d.key] = s;
        break;
      case "email":
        if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(s)) errors[`custom_fields.${d.key}`] = "Enter a valid email address";
        else values[d.key] = s.toLowerCase();
        break;
      case "url":
        if (!/^https?:\/\/\S+$/i.test(s)) errors[`custom_fields.${d.key}`] = "Enter a valid URL";
        else values[d.key] = s;
        break;
      case "select":
      case "multiselect":
        if (!(d.options ?? []).includes(s)) errors[`custom_fields.${d.key}`] = "Choose one of the options";
        else values[d.key] = s;
        break;
      default:
        values[d.key] = s.slice(0, 2000);
    }
  }
  return { values, errors };
}
