export function workspaceRecordSearchStatus(
  term: string,
  loading: boolean,
  results: Record<string, readonly unknown[]> | null,
) {
  if (!term) return "idle";
  if (loading) return "loading";
  if (results === null) return "failed";
  return Object.values(results).some((rows) => rows.length > 0) ? "results" : "empty";
}
