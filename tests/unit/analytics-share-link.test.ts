import { expect, it } from "vitest";
import { absoluteAnalyticsShareLink, analyticsSharePath } from "@/features/platform/analytics-share-link-model";
const now = new Date("2026-12-20T00:00:00Z");
const cfg = {
  from: "2026-12-01",
  through: "2026-12-19",
  currency: "AED",
  metrics: ["collected"],
  savedName: "Private label",
  results: [201],
};
it("shares canonical range configuration only and cannot produce an external destination", () => {
  const path = analyticsSharePath("ar", cfg, now);
  expect(path).toBe("/ar/admin/analytics/range?from=2026-12-01&through=2026-12-19&currency=AED&metric=collected");
  expect(absoluteAnalyticsShareLink("https://crm.example", path!)).toBe("https://crm.example" + path);
  expect(absoluteAnalyticsShareLink("https://crm.example", "//other.example")).toBeNull();
  expect(absoluteAnalyticsShareLink("https://crm.example/anything", path!)).toBeNull();
  expect(analyticsSharePath("//other.example", cfg, now)).toBeNull();
  expect(analyticsSharePath("en", { ...cfg, metrics: ["secret"] }, now)).toBeNull();
  expect(analyticsSharePath("en", { ...cfg, through: "2027-01-01" }, now)).toBeNull();
});
