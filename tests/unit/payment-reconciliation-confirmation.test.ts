import { expect, it } from "vitest";
import { statementIdentity } from "@/features/platform/payment-reconciliation";
it("normalizes aliases, preserves immutable line IDs and rejects malformed identifiers", () => {
  expect(statementIdentity(" Treasury-AED ", " Statement01:008 ")).toEqual({
    account: "treasury-aed",
    identifier: "Statement01:008",
  });
  expect(statementIdentity("Treasury AED", "Line01")).toBeNull();
  expect(statementIdentity("Treasury-AED", "../bank number")).toBeNull();
  expect(statementIdentity("Treasury-AED", "x".repeat(97))).toBeNull();
});
