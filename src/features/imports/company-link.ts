/** Exact active company name matching for contact imports; ambiguous names never choose a row. */
export function importCompanyIndex(rows: readonly { id: string; name: string }[]): Map<string, string | null> {
  const index = new Map<string, string | null>();
  for (const row of rows) {
    const key = row.name.trim().toLowerCase();
    if (!key) continue;
    if (index.has(key) && index.get(key) !== row.id) index.set(key, null);
    else if (!index.has(key)) index.set(key, row.id);
  }
  return index;
}
export function resolveImportCompany(
  value: unknown,
  index: Map<string, string | null> | null,
): { ok: true; id: string | null } | { ok: false } {
  if (value === undefined || value === null || String(value).trim() === "") return { ok: true, id: null };
  const id = index?.get(String(value).trim().toLowerCase());
  return id ? { ok: true, id } : { ok: false };
}
