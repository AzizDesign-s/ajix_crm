export const emailHistoryFilters = ["sent", "failed", "not_configured", "pending"] as const;
export function filterEmailHistory<T extends { subject: string; to_email: string; status: string }>(
  rows: readonly T[],
  query: unknown,
  state: unknown,
) {
  const term = typeof query === "string" ? query.trim().slice(0, 100).toLocaleLowerCase() : "";
  const status = typeof state === "string" && emailHistoryFilters.some((value) => value === state) ? state : "";
  return rows.filter(
    (row) =>
      (!term || row.subject.toLocaleLowerCase().includes(term) || row.to_email.toLocaleLowerCase().includes(term)) &&
      (!status || (status === "pending" ? row.status === "queued" || row.status === "unknown" : row.status === status)),
  );
}
