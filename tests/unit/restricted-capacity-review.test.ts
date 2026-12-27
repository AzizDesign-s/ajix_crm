import { describe, expect, it } from "vitest";
import { restrictedCapacityReview } from "@/features/platform/restricted-capacity-review-model";
const org = "78fb8f23-5964-4128-b07b-d0f13efa286c",
  version = "78fb8f23-5964-4128-b07b-d0f13efa286d";
const at = "2026-12-22T12:00:00+00:00";
const review = {
  contract: { version, organization_id: org },
  launch_enabled: false,
  terms: [{ license_key: "lite", prepared_quantity: 5, approved_quantity: 5, approved_at: at }],
};
const launch = {
  package_version_id: version,
  runtime_enabled: false,
  entries: [{ license_key: "lite", approved_quantity: 5, approved_at: at, opt_in_recorded: true, reviewed_at: at }],
};
describe("restricted capacity review evidence", () => {
  it("distinguishes current review evidence from historical or absent approvals", () => {
    expect(restrictedCapacityReview(org, version, review, launch)?.[0]?.state).toBe("reviewReady");
    expect(
      restrictedCapacityReview(
        org,
        version,
        { ...review, terms: [{ ...review.terms[0], approved_quantity: null, approved_at: null }] },
        { ...launch, entries: [] },
      )?.[0]?.state,
    ).toBe("approvalMissing");
  });
  it("fails closed on contract mismatch, differing snapshots, or unavailable RPC", () => {
    expect(restrictedCapacityReview(org, version, review, null)).toBeNull();
    expect(restrictedCapacityReview(org, org, review, launch)).toBeNull();
    expect(restrictedCapacityReview(org, version, review, { ...launch, entries: [] })).toBeNull();
  });
});
