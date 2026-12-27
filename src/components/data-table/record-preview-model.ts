import { recordRowDetailPath } from "./record-row-menu-model";

type PreviewRow = Record<string, unknown> & { id: string };
type PreviewLink = { href?: string; hrefKey?: string };
export type RecordPreviewEntry = { id: string; href: string };

/** Only records already present in this exact list page; no network, storage or cross-list lookup. */
export function recordPreviewEntries(
  rows: readonly PreviewRow[],
  link: PreviewLink,
  locale: string,
  pathname: string,
): RecordPreviewEntry[] {
  const entries: RecordPreviewEntry[] = [];
  const seen = new Set<string>();
  for (const row of rows) {
    const href = link.hrefKey ? String(row[link.hrefKey] ?? "") : `${link.href ?? ""}/${row.id}`;
    const detail = recordRowDetailPath(row.id, href, locale);
    if (
      !detail ||
      !detail.startsWith(pathname + "/") ||
      detail.slice(pathname.length + 1) !== row.id ||
      seen.has(row.id)
    )
      continue;
    seen.add(row.id);
    entries.push({ id: row.id, href });
  }
  return entries;
}

export function recordPreviewPosition(entries: readonly RecordPreviewEntry[], id: string) {
  const index = entries.findIndex((entry) => entry.id === id);
  if (index < 0) return null;
  return {
    index,
    total: entries.length,
    current: entries[index]!,
    previous: entries[index - 1] ?? null,
    next: entries[index + 1] ?? null,
  };
}
