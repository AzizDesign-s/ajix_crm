/** Return a reordered authorized list, or null for a no-op/invalid drag. */
export function reorderPreference(items: readonly string[], from: string, to: string): string[] | null {
  const start = items.indexOf(from);
  const end = items.indexOf(to);
  if (start < 0 || end < 0 || start === end || new Set(items).size !== items.length) return null;
  const next = [...items];
  next.splice(start, 1);
  next.splice(end, 0, from);
  return next;
}
