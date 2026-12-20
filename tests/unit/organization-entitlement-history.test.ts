import { expect, it } from "vitest";
import { entitlementHistory } from "@/features/platform/organization-entitlement-history-model";
it("limits history and projects out identity fields", () => {
  const row = {
    id: "00000000-0000-4000-8000-000000000001",
    module_key: "leads",
    name: "Leads",
    name_ar: null,
    action: "entitlement_cleared",
    created_at: "2026-12-19T14:00:00+00:00",
    actor_id: "private",
  };
  expect(entitlementHistory.parse([row])[0]).not.toHaveProperty("actor_id");
  expect(entitlementHistory.safeParse(Array(26).fill(row)).success).toBe(false);
  expect(entitlementHistory.safeParse([{ ...row, action: "unexpected" }]).success).toBe(false);
});
