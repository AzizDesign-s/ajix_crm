type Preferences = { order: string[]; hidden: string[]; pinned: string | null };

export function resolveOptimusColumns<T extends { key: string; required?: boolean }>(
  columns: readonly T[],
  raw: string,
) {
  let candidate: Partial<Preferences> | null = null;
  try {
    candidate = raw ? JSON.parse(raw) : null;
  } catch {
    // Older and malformed preferences are reset to the current defaults.
  }
  const all = new Map(columns.map((column) => [column.key, column]));
  const knownKeys = (keys: unknown) =>
    Array.isArray(keys) ? keys.filter((key): key is string => typeof key === "string" && all.has(key)) : [];
  const order = [...new Set([...knownKeys(candidate?.order), ...all.keys()])];
  const hidden = new Set(knownKeys(candidate?.hidden).filter((key) => !all.get(key)?.required));
  if (hidden.size === all.size) hidden.delete(order[0] ?? "");
  const pinned =
    typeof candidate?.pinned === "string" && all.has(candidate.pinned) && !hidden.has(candidate.pinned)
      ? candidate.pinned
      : null;
  return { order, hidden, all, pinned };
}

export function reorderOptimusColumns(order: readonly string[], source: string, target: string): string[] | null {
  const start = order.indexOf(source);
  const end = order.indexOf(target);
  if (start < 0 || end < 0 || start === end) return null;
  const next = [...order];
  next.splice(start, 1);
  next.splice(end, 0, source);
  return next;
}
