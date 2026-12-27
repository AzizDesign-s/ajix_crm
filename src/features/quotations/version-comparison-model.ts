export const comparisonItemLimit = 200;
export const comparisonLineColumns =
  "product_id,item_type,name,description,quantity,unit,unit_price,discount_percent,tax_rate,tax_category" as const;

export function previousQuotationVersion<T extends { version_no: number }>(versions: readonly T[], selected: number) {
  return versions.reduce<T | null>(
    (latest, row) => (row.version_no < selected && (!latest || row.version_no > latest.version_no) ? row : latest),
    null,
  );
}

const lineGroups = {
  item: ["product_id", "item_type", "name", "description"],
  quantity: ["quantity", "unit"],
  price: ["unit_price"],
  discount: ["discount_percent"],
  tax: ["tax_rate", "tax_category"],
} as const;

type LineGroup = keyof typeof lineGroups;
export type ChangedLinePosition =
  | { position: number; kind: "changed"; groups: LineGroup[] }
  | { position: number; kind: "onlyPrevious" | "onlySelected" };

export function changedLinePositions(
  before: Record<string, unknown>[],
  after: Record<string, unknown>[],
): ChangedLinePosition[] | null {
  const length = Math.max(before.length, after.length);
  if (length > comparisonItemLimit) return null;
  const results: ChangedLinePosition[] = [];
  for (let index = 0; index < length; index++) {
    const previous = before[index];
    const selected = after[index];
    if (!previous || !selected) {
      if (previous || selected) results.push({ position: index + 1, kind: previous ? "onlyPrevious" : "onlySelected" });
      continue;
    }
    const groups = (Object.keys(lineGroups) as LineGroup[]).filter((group) =>
      lineGroups[group].some((key) => (previous[key] ?? null) !== (selected[key] ?? null)),
    );
    if (groups.length) results.push({ position: index + 1, kind: "changed", groups });
  }
  return results;
}
export function changedLineGroups(before: Record<string, unknown>[], after: Record<string, unknown>[]) {
  const changes = changedLinePositions(before, after);
  if (!changes) return null;
  const groups = new Set(changes.flatMap((change) => (change.kind === "changed" ? change.groups : [])));
  return (Object.keys(lineGroups) as LineGroup[]).filter((group) => groups.has(group));
}
