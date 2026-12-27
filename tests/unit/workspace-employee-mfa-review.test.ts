import { describe, expect, it } from "vitest";
import { employeeMfaReview } from "@/features/team/workspace-employee-mfa-review-model";

describe("employee MFA enrollment review", () => {
  it("accepts only exact bounded summary and member states", () => {
    expect(employeeMfaReview({ kind: "summary", total: 3, verified: 2, without_verified: 1 }, "summary")).toEqual({
      kind: "summary",
      total: 3,
      verified: 2,
      without_verified: 1,
    });
    expect(employeeMfaReview({ kind: "member", verified: false }, "member")).toEqual({
      kind: "member",
      verified: false,
    });
  });
  it("rejects unavailable, inconsistent, wrong-kind and sensitive extra data", () => {
    expect(employeeMfaReview(null, "member")).toBeNull();
    expect(employeeMfaReview({ kind: "summary", total: 3, verified: 2, without_verified: 2 }, "summary")).toBeNull();
    expect(employeeMfaReview({ kind: "member", verified: true, factor_id: "sensitive" }, "member")).toBeNull();
    expect(employeeMfaReview({ kind: "member", verified: true }, "summary")).toBeNull();
  });
});
