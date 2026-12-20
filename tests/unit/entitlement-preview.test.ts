import { expect, it } from "vitest";
import { entitlementPreview } from "@/features/platform/entitlement-preview-model";
it("distinguishes denied eligibility, missing activation, and unavailable preview data", () => {
  const value = {
    before: false,
    after: true,
    available: true,
    included: false,
    current_override: null,
    activation: null,
    prerequisites_missing: [],
  };
  expect(entitlementPreview.parse(value)).toEqual(value);
  expect(entitlementPreview.safeParse(null).success).toBe(false);
  expect(entitlementPreview.safeParse({ ...value, after: undefined }).success).toBe(false);
});
