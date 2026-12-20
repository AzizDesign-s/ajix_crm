export const packageComparisonFields = [
  "currency",
  "monthly_price",
  "annual_price",
  "user_limit",
  "storage_limit_mb",
  "trial_days",
  "notes",
] as const;

type PackageComparisonField = (typeof packageComparisonFields)[number];
type Pricing = Record<PackageComparisonField, string | number | null> & { modules: Record<string, string> };

export function comparePackageVersions(live: Pricing, draft: Pricing) {
  const values = packageComparisonFields.filter(
    (key) =>
      live[key] !== draft[key] ||
      ((key === "monthly_price" || key === "annual_price") &&
        (live[key] !== null || draft[key] !== null) &&
        live.currency !== draft.currency),
  );
  const keys = [...new Set([...Object.keys(live.modules), ...Object.keys(draft.modules)])].sort();
  const modules = keys.flatMap((key) => {
    const before = Object.hasOwn(live.modules, key) ? (live.modules[key] ?? "none") : "none";
    const after = Object.hasOwn(draft.modules, key) ? (draft.modules[key] ?? "none") : "none";
    return before === after ? [] : [{ key, before, after }];
  });
  return { values, modules };
}
