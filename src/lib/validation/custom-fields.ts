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
        return { ...base, type: "select", options: (d.options ?? []).map((o) => ({ value: o, label: o })) };
      case "multiselect":
        return { ...base, type: "multiselect", options: (d.options ?? []).map((o) => ({ value: o, label: o })) };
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
export const customFieldValidationMessages = {
  required: "This field is required",
  number: "Enter a valid number",
  date: "Enter a valid date",
  email: "Enter a valid email address",
  url: "Enter a valid URL",
  multiple: "Choose valid options",
  select: "Choose one of the options",
} as const;
export type CustomFieldValidationMessages = { [K in keyof typeof customFieldValidationMessages]: string };

export function validateCustomFields(
  defs: CustomFieldDef[],
  input: Record<string, unknown> | undefined,
  existing: Record<string, unknown> = {},
  messages: CustomFieldValidationMessages = customFieldValidationMessages,
): { values: Record<string, unknown>; errors: Record<string, string> } {
  const values: Record<string, unknown> = { ...existing };
  const errors: Record<string, string> = {};
  for (const d of defs) {
    const raw = input && Object.hasOwn(input, d.key) ? input[d.key] : existing[d.key];
    const empty = raw === undefined || raw === null || raw === "" || (Array.isArray(raw) && raw.length === 0);
    if (empty) {
      if (d.is_required) errors[`custom_fields.${d.key}`] = messages.required;
      delete values[d.key];
      continue;
    }
    const s = String(raw).trim();
    switch (d.field_type) {
      case "number":
      case "currency": {
        const n = Number(s);
        if (!Number.isFinite(n)) errors[`custom_fields.${d.key}`] = messages.number;
        else values[d.key] = n;
        break;
      }
      case "boolean":
        values[d.key] = raw === true || s === "true" || s === "on";
        break;
      case "date":
        if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) errors[`custom_fields.${d.key}`] = messages.date;
        else values[d.key] = s;
        break;
      case "email":
        if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(s)) errors[`custom_fields.${d.key}`] = messages.email;
        else values[d.key] = s.toLowerCase();
        break;
      case "url":
        if (!/^https?:\/\/\S+$/i.test(s)) errors[`custom_fields.${d.key}`] = messages.url;
        else values[d.key] = s;
        break;
      case "multiselect": {
        const selected = Array.isArray(raw) ? raw : typeof raw === "string" ? [raw] : [];
        if (!selected.length || selected.some((v) => typeof v !== "string" || !(d.options ?? []).includes(v)))
          errors[`custom_fields.${d.key}`] = messages.multiple;
        else values[d.key] = [...new Set(selected)];
        break;
      }
      case "select":
        if (!(d.options ?? []).includes(s)) errors[`custom_fields.${d.key}`] = messages.select;
        else values[d.key] = s;
        break;
      default:
        values[d.key] = s.slice(0, 2000);
    }
  }
  return { values, errors };
}

/** Display a custom value without flattening array items together or rendering raw objects. */
export function formatCustomFieldValue(value: unknown, locale: string): string | null {
  if (Array.isArray(value))
    return value.filter((item): item is string => typeof item === "string").join(locale === "ar" ? "، " : ", ") || null;
  if (typeof value === "boolean") return value ? (locale === "ar" ? "نعم" : "Yes") : locale === "ar" ? "لا" : "No";
  return typeof value === "number" || typeof value === "string" ? String(value) : null;
}
