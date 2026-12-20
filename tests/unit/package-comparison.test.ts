import { expect, test } from "vitest";
import { comparePackageVersions } from "@/features/platform/package-comparison";
const live = {
  currency: "AED",
  monthly_price: 90,
  annual_price: null,
  user_limit: 10,
  storage_limit_mb: 1000,
  trial_days: 0,
  notes: null,
  modules: { core: "included", analytics: "optional", reporting: "included" },
};
test("marks changed currency and comparable prices but does not invent a price", () => {
  expect(comparePackageVersions(live, { ...live, currency: "USD" }).values).toEqual(["currency", "monthly_price"]);
});
test("reports additions, removals and mode changes, preserving zero versus null", () => {
  const diff = comparePackageVersions(live, {
    ...live,
    monthly_price: 0,
    annual_price: 0,
    modules: { core: "included", analytics: "included", extra: "included" },
  });
  expect(diff.values).toEqual(["monthly_price", "annual_price"]);
  expect(diff.modules).toEqual([
    { key: "analytics", before: "optional", after: "included" },
    { key: "extra", before: "none", after: "included" },
    { key: "reporting", before: "included", after: "none" },
  ]);
});
test("ignores module order and absent versus explicitly excluded modules", () => {
  expect(comparePackageVersions(live, { ...live, modules: { ...live.modules, extra: "none" } })).toEqual({
    values: [],
    modules: [],
  });
});
