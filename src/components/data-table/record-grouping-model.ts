export const GROUP_KEY = "group";

/** Columns with a small set of repeated values, where a heading per value helps. */
const GROUPABLE = new Set([
  "status_name",
  "source_name",
  "priority",
  "owner_name",
  "company_name",
  "stage_name",
  "item_type",
  "unit",
  "tax_label",
  "status",
  "industry",
  "segment",
  "size_range",
]);

export function groupKey(value: unknown): string | null {
  return typeof value === "string" && GROUPABLE.has(value) ? value : null;
}

/**
 * Brings the rows of one page together by a column, keeping the list order inside each group.
 * Groups follow their first row; rows without a value come last.
 */
export function groupPageRows<T extends { id: string }>(
  rows: readonly T[],
  value: (row: T) => string | null,
): { rows: T[]; headings: Map<string, { value: string | null; count: number }> } {
  const groups = new Map<string | null, T[]>();
  for (const row of rows) {
    const key = value(row);
    const group = groups.get(key);
    if (group) group.push(row);
    else groups.set(key, [row]);
  }
  const ordered = [...groups].sort(([a], [b]) => Number(a === null) - Number(b === null));
  return {
    rows: ordered.flatMap(([, items]) => items),
    headings: new Map(ordered.map(([key, items]) => [items[0]!.id, { value: key, count: items.length }])),
  };
}
