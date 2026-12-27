import { z } from "zod";
import { EXPORT_FORMATS } from "./export-format";
import { MAX_WORKSPACE_EXPORT_ROWS } from "./workspace-export";

export const selectedExportLimit = 100;
export const selectedExportMaxBytes = 16384;
const selection = z.strictObject({
  ids: z.array(z.uuid()).min(1).max(selectedExportLimit),
  filters: z.string().max(8192),
});
export function parseSelectedExport(input: unknown) {
  const parsed = selection.safeParse(input);
  if (!parsed.success) return null;
  const ids = parsed.data.ids.map((id) => id.toLowerCase());
  if (new Set(ids).size !== ids.length) return null;
  return { ids, filters: new URLSearchParams(parsed.data.filters) };
}
export function selectedRowsMatch(expected: Set<string>, rows: readonly Record<string, unknown>[]) {
  if (expected.size !== rows.length) return false;
  const actual = new Set(rows.map(({ id }) => id));
  return actual.size === expected.size && [...expected].every((id) => actual.has(id));
}
export function currentPageSelectedIds(rows: readonly { id: string }[], selection: Record<string, boolean>) {
  return rows.filter(({ id }) => selection[id] === true).map(({ id }) => id);
}

const matching = z.strictObject({
  expectedCount: z.number().int().min(1).max(MAX_WORKSPACE_EXPORT_ROWS),
  filters: z.string().max(8192),
  format: z.enum(EXPORT_FORMATS).optional(),
});
export function parseMatchingExport(input: unknown) {
  const parsed = matching.safeParse(input);
  return parsed.success
    ? {
        expectedCount: parsed.data.expectedCount,
        filters: new URLSearchParams(parsed.data.filters),
        ...(parsed.data.format ? { format: parsed.data.format } : {}),
      }
    : null;
}
export const matchingCountUnchanged = (confirmed: number, actual: number | null) => confirmed === actual;
