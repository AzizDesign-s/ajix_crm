import type { LayoutField, RecordLayout } from "./record-layout-model";

/**
 * A complete layout to edit: every field sits in exactly one section. Fields the stored layout does not mention keep
 * their standard section, and fields that no longer exist are dropped with the rules that used them.
 */
export function editableLayout(
  layout: RecordLayout | null,
  fields: readonly LayoutField[],
  untitled: string,
): RecordLayout {
  const known = new Map(fields.map((field) => [field.name, field]));
  const has = (name: string) => known.has(name);
  const sections = (layout?.sections ?? []).map((section) => ({ ...section, fields: section.fields.filter(has) }));
  const placed = new Set(sections.flatMap((section) => section.fields));
  const added = new Map<string, string[]>();
  for (const field of fields) {
    if (placed.has(field.name)) continue;
    const title = (field.section || untitled).slice(0, 60);
    added.set(title, [...(added.get(title) ?? []), field.name]);
  }
  for (const [title, names] of added) {
    const same = sections.find((section) => section.title === title);
    if (same) same.fields.push(...names);
    else sections.push({ title, fields: names });
  }
  return {
    sections,
    hidden: (layout?.hidden ?? []).filter((name) => has(name) && !known.get(name)!.needed),
    required: (layout?.required ?? []).filter(has),
    limits: Object.fromEntries(Object.entries(layout?.limits ?? {}).filter(([name]) => has(name))),
    rules: (layout?.rules ?? []).filter((rule) => has(rule.when) && has(rule.field)),
  };
}
