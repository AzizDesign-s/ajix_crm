/** Remembers, for this browser tab only, the order of the last opened list page. Holds record ids, never details. */
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const keyOf = (scope: string) => `ajix-record-order:v1:${scope}`;

export function recordNeighbours(raw: string | null, id: string) {
  if (!raw || raw.length > 10_000) return null;
  const ids = raw.split(",");
  if (ids.length > 200 || new Set(ids).size !== ids.length || !ids.every((value) => uuid.test(value))) return null;
  const index = ids.indexOf(id);
  if (index < 0 || ids.length < 2) return null;
  return { previous: ids[index - 1] ?? null, next: ids[index + 1] ?? null, position: index + 1, total: ids.length };
}
export function rememberRecordOrder(scope: string, ids: readonly string[]) {
  try {
    window.sessionStorage.setItem(keyOf(scope), ids.join(","));
  } catch {
    // Without tab storage the list simply offers no previous and next links.
  }
}
export function readRecordOrder(scope: string) {
  try {
    return window.sessionStorage.getItem(keyOf(scope));
  } catch {
    return null;
  }
}
