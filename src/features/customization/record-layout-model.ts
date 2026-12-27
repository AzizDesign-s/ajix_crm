import { z } from "zod";
import type { FieldSpec, FormSection } from "@/components/forms/record-form";

export const layoutEntities = ["lead", "contact", "company", "deal", "product"] as const;
export type LayoutEntity = (typeof layoutEntities)[number];
export const layoutTables = {
  lead: "leads",
  contact: "contacts",
  company: "companies",
  deal: "deals",
  product: "products",
} as const satisfies Record<LayoutEntity, string>;
export const MAX_LAYOUT_SECTIONS = 12;
export const MAX_LAYOUT_RULES = 20;

const name = z.string().regex(/^(custom_fields\.)?[a-z][a-z0-9_]{0,62}$/);
const unique = (max: number) =>
  z
    .array(name)
    .max(max)
    .refine((names) => new Set(names).size === names.length);
const limit = z
  .strictObject({ min: z.number().optional(), max: z.number().optional() })
  .refine(({ min, max }) => (min !== undefined || max !== undefined) && !(min! > max!));

/** The same shape private.record_layout_valid accepts. */
export const recordLayoutSchema = z
  .strictObject({
    sections: z
      .array(
        z.strictObject({
          title: z.string().trim().min(1).max(60),
          titleAr: z.string().trim().max(60).optional(),
          fields: unique(80),
        }),
      )
      .max(MAX_LAYOUT_SECTIONS),
    hidden: unique(80),
    required: unique(80),
    limits: z.record(name, limit),
    rules: z
      .array(
        z
          .strictObject({
            when: name,
            /** Empty means "has any value". */
            is: z.array(z.string().min(1).max(200)).max(30),
            then: z.enum(["show", "require"]),
            field: name,
          })
          .refine((rule) => rule.when !== rule.field),
      )
      .max(MAX_LAYOUT_RULES),
  })
  .refine((layout) => {
    const placed = layout.sections.flatMap((section) => section.fields);
    return new Set(placed).size === placed.length && !layout.hidden.some((field) => layout.required.includes(field));
  });
export type RecordLayout = z.infer<typeof recordLayoutSchema>;
export type LayoutRule = RecordLayout["rules"][number];
export const emptyLayout: RecordLayout = { sections: [], hidden: [], required: [], limits: {}, rules: [] };

const blank = (value: unknown) =>
  value === undefined || value === null || value === "" || value === false || (Array.isArray(value) && !value.length);

/** True when the watched field has one of the chosen values, or any value when none is chosen. */
export function ruleMatches(rule: Pick<LayoutRule, "is">, value: unknown) {
  if (!rule.is.length) return !blank(value);
  const values = Array.isArray(value)
    ? value.map(String)
    : [typeof value === "boolean" ? String(value) : (value ?? "")];
  return values.some((item) => rule.is.includes(String(item)));
}

export type FieldState = Pick<FieldSpec, "name" | "required" | "concealed" | "showRules" | "requireRules">;
/** What a layout means for one field, given the values entered so far. */
export function fieldState(field: FieldState, values: Record<string, unknown>) {
  const shown =
    !field.concealed &&
    (!field.showRules?.length || field.showRules.some((rule) => ruleMatches(rule, values[rule.field])));
  const required = field.required || Boolean(field.requireRules?.some((rule) => ruleMatches(rule, values[rule.field])));
  return { shown, required: shown && Boolean(required) };
}

/**
 * Arranges a form the way the workspace chose. Fields the layout does not mention stay in their own section, so a
 * new field is never lost, and concealed fields keep their value instead of being cleared.
 */
export function applyRecordLayout(sections: FormSection[], layout: RecordLayout | null, locale: string): FormSection[] {
  if (!layout) return sections;
  const known = new Map(sections.flatMap((section) => section.fields.map((field) => [field.name, field] as const)));
  const placed = new Set<string>();
  const arrange = (field: FieldSpec): FieldSpec => {
    if (field.type === "hidden") return field;
    // A field the form itself needs can never be concealed by a layout.
    const needed = Boolean(field.required);
    const canRequire = !field.readOnly && field.type !== "checkbox";
    const rules = layout.rules.filter((rule) => rule.field === field.name && known.has(rule.when));
    const showRules = needed
      ? []
      : rules.filter((rule) => rule.then === "show").map(({ when, is }) => ({ field: when, is }));
    const requireRules = canRequire
      ? rules.filter((rule) => rule.then === "require").map(({ when, is }) => ({ field: when, is }))
      : [];
    const limits = Object.hasOwn(layout.limits, field.name) ? layout.limits[field.name] : undefined;
    return {
      ...field,
      ...(canRequire && layout.required.includes(field.name) ? { required: true } : {}),
      ...(!needed && layout.hidden.includes(field.name) ? { concealed: true } : {}),
      ...(showRules.length ? { showRules } : {}),
      ...(requireRules.length ? { requireRules } : {}),
      ...(limits && !field.readOnly ? { limits } : {}),
    };
  };
  const chosen = layout.sections.map((section) => ({
    title: (locale === "ar" && section.titleAr) || section.title,
    fields: section.fields.flatMap((fieldName) => {
      const field = known.get(fieldName);
      if (!field || placed.has(fieldName)) return [];
      placed.add(fieldName);
      return [arrange(field)];
    }),
  }));
  const rest = sections.map((section) => ({
    ...section,
    fields: section.fields.filter((field) => !placed.has(field.name)).map(arrange),
  }));
  return [...chosen, ...rest].filter((section) => section.fields.length);
}

export type LayoutMessages = {
  required: string;
  min: (limit: number) => string;
  max: (limit: number) => string;
  short: (limit: number) => string;
  long: (limit: number) => string;
};

/**
 * The same rules on the server. `values` holds the checked values by form field name, and only fields this person can
 * change are judged, so a rule can never trap someone on a field they are not allowed to fill in.
 */
export function recordLayoutErrors(
  layout: RecordLayout | null,
  values: Record<string, unknown>,
  judged: (field: string) => boolean,
  messages: LayoutMessages,
): Record<string, string> {
  const errors: Record<string, string> = {};
  if (!layout) return errors;
  const rulesFor = (field: string, then: LayoutRule["then"]) =>
    layout.rules.filter((rule) => rule.field === field && rule.then === then);
  const names = new Set([
    ...layout.required,
    ...layout.rules.filter((rule) => rule.then === "require").map((rule) => rule.field),
    ...Object.keys(layout.limits),
  ]);
  for (const field of names) {
    if (!judged(field)) continue;
    const value = values[field];
    const { shown, required } = fieldState(
      {
        name: field,
        required: layout.required.includes(field),
        concealed: layout.hidden.includes(field),
        showRules: rulesFor(field, "show").map(({ when, is }) => ({ field: when, is })),
        requireRules: rulesFor(field, "require").map(({ when, is }) => ({ field: when, is })),
      },
      values,
    );
    if (!shown || typeof value === "boolean") continue;
    if (blank(value)) {
      if (required) errors[field] = messages.required;
      continue;
    }
    const limits = Object.hasOwn(layout.limits, field) ? layout.limits[field]! : {};
    if (typeof value === "number") {
      if (limits.min !== undefined && value < limits.min) errors[field] = messages.min(limits.min);
      else if (limits.max !== undefined && value > limits.max) errors[field] = messages.max(limits.max);
    } else if (typeof value === "string") {
      if (limits.min !== undefined && value.length < limits.min) errors[field] = messages.short(limits.min);
      else if (limits.max !== undefined && value.length > limits.max) errors[field] = messages.long(limits.max);
    }
  }
  return errors;
}

/** Quick edit shows a few fields only, so a change that could trigger or break a conditional rule needs the full form. */
export function quickEditNeedsForm(layout: RecordLayout | null, changed: Record<string, unknown>) {
  return Boolean(
    layout?.rules.some(
      (rule) =>
        rule.then === "require" &&
        ((rule.when in changed && ruleMatches(rule, changed[rule.when])) ||
          (rule.field in changed && blank(changed[rule.field]))),
    ),
  );
}

/** Orders a record's details like its form and leaves out concealed fields. Rows without a field keep their place last. */
export function arrangeDetails<T extends { field?: string }>(items: T[], layout: RecordLayout | null): T[] {
  if (!layout) return items;
  const order = layout.sections.flatMap((section) => section.fields);
  const place = (item: T) => {
    const index = item.field ? order.indexOf(item.field) : -1;
    return index < 0 ? order.length : index;
  };
  return items
    .filter((item) => !item.field || !layout.hidden.includes(item.field))
    .map((item, index) => ({ item, index }))
    .sort((a, b) => place(a.item) - place(b.item) || a.index - b.index)
    .map(({ item }) => item);
}

export type LayoutField = {
  name: string;
  label: string;
  section: string;
  kind: "number" | "text" | "choice" | "checkbox" | "other";
  /** Always needed by the form, so it can be moved but not concealed. */
  needed: boolean;
  options: { value: string; label: string }[];
};
/** Lists of people or records are too long and change too often to be offered as rule values. */
const MAX_CHOICES = 30;
const RECORD_LISTS = ["owner_id", "contact_id", "company_id", "campaign_id", "category_id"];

export function layoutFields(sections: FormSection[], yes: string, no: string): LayoutField[] {
  return sections.flatMap((section) =>
    section.fields
      .filter((field) => field.type !== "hidden")
      .map((field) => {
        const listed = field.options ?? field.groupedOptions ?? [];
        const choices =
          field.type === "checkbox"
            ? [
                { value: "true", label: yes },
                { value: "false", label: no },
              ]
            : listed.length <= MAX_CHOICES && !RECORD_LISTS.includes(field.name)
              ? listed.map(({ value, label }) => ({ value, label }))
              : [];
        return {
          name: field.name,
          label: field.label,
          section: section.title ?? "",
          kind:
            field.type === "number" || field.type === "currency"
              ? "number"
              : field.type === "select" || field.type === "multiselect"
                ? "choice"
                : field.type === "checkbox"
                  ? "checkbox"
                  : field.type === "date" || field.type === "datetime"
                    ? "other"
                    : "text",
          needed: Boolean(field.required),
          options: choices,
        } satisfies LayoutField;
      }),
  );
}

/** Why a layout cannot be saved for these fields, or null when it can. */
export function layoutProblem(layout: RecordLayout, fields: readonly LayoutField[]) {
  const known = new Map(fields.map((field) => [field.name, field]));
  const used = [
    ...layout.sections.flatMap((section) => section.fields),
    ...layout.hidden,
    ...layout.required,
    ...Object.keys(layout.limits),
    ...layout.rules.flatMap((rule) => [rule.when, rule.field]),
  ];
  if (used.some((field) => !known.has(field))) return "unknown" as const;
  const needed = (field: string) => known.get(field)!.needed;
  if (layout.hidden.some(needed) || layout.rules.some((rule) => rule.then === "show" && needed(rule.field)))
    return "needed" as const;
  if (
    layout.required.some((field) => known.get(field)!.kind === "checkbox") ||
    layout.rules.some((rule) => rule.then === "require" && known.get(rule.field)!.kind === "checkbox")
  )
    return "checkbox" as const;
  if (Object.keys(layout.limits).some((field) => !["number", "text"].includes(known.get(field)!.kind)))
    return "limit" as const;
  // A concealed field cannot be asked for, and nobody could fill in the field that triggers a rule.
  if (layout.rules.some((rule) => layout.hidden.includes(rule.field) || layout.hidden.includes(rule.when)))
    return "hiddenRule" as const;
  return null;
}
