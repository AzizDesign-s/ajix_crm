import { describe, expect, it } from "vitest";
import { workspaceOfferComparison, selectedWorkspaceOffer } from "@/features/platform/workspace-package-offer-model";
const current = {
  id: "00000000-0000-4000-8000-000000000001",
  name: "Reference",
  version: 1,
  currency: "AED",
  monthly_price: null,
  annual_price: "125.00",
  user_limit: 4,
  storage_limit_mb: 500,
  trial_days: 14,
  modules: [{ key: "leads", inclusion: "included" }],
};
const offer = { ...current, id: "00000000-0000-4000-8000-000000000002", name: "Offer" };
describe("published offer comparison", () => {
  it("preserves published decimal price strings without fabricating missing terms", () => {
    const data = workspaceOfferComparison.parse({ current, offers: [offer] });
    expect(data.current?.monthly_price).toBeNull();
    expect(data.current?.annual_price).toBe("125.00");
    expect(selectedWorkspaceOffer(data, offer.id)).toEqual(offer);
    expect(selectedWorkspaceOffer(data, "missing")).toEqual(offer);
  });
  it("rejects an unreviewed price or private metadata", () => {
    expect(
      workspaceOfferComparison.safeParse({ current: { ...current, monthly_price: "-4" }, offers: [] }).success,
    ).toBe(false);
    expect(workspaceOfferComparison.safeParse({ current: { ...current, notes: "internal" }, offers: [] }).success).toBe(
      false,
    );
    expect(selectedWorkspaceOffer({ current: null, offers: [] }, "")).toBeNull();
  });
});
