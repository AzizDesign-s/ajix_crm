export const syncFilters = {
  audit: { scope: ["platform", "organization"], actor_type: ["platform", "user", "support", "system", "integration"] },
  organizations: { status: ["active", "suspended", "offboarding", "archived"], sort: ["name"], dir: ["asc", "desc"] },
  billing: { status: ["draft", "issued", "partially_paid", "paid", "overdue", "void"], order: ["due", "balance"] },
  subscriptions: {
    status: ["trialing", "active", "grace", "suspended", "expired", "cancelled"],
    cycle: ["monthly", "annual", "custom"],
    order: ["latest", "newest"],
    deadline: ["past", "7", "30", "90"],
  },
} as const;
export type SavedViewArea = keyof typeof syncFilters;
export type SyncView = { name: string; filters: Record<string, string> };
export function isSavedViewArea(value: string): value is SavedViewArea {
  return Object.hasOwn(syncFilters, value);
}
export function syncQuery(area: SavedViewArea, input: string) {
  const allowed: Record<string, readonly string[]> = syncFilters[area];
  const query = new URLSearchParams(input);
  return Object.fromEntries(
    Object.keys(allowed).flatMap((key) => {
      const values = query.getAll(key);
      return values.length === 1 && allowed[key]?.includes(values[0] ?? "") ? [[key, values[0] ?? ""]] : [];
    }),
  );
}
