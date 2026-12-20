import { expect, it } from "vitest";
import { statementEntry, matchStatus } from "@/features/platform/payment-reconciliation";

it("accepts only exact supported amounts and categorizes all match counts", () => {
  const entry = { invoice: " INV-1 ", currency: "AED", amount: "99.01", date: "2026-12-19" };
  expect(statementEntry(entry)).toMatchObject({ invoice: "INV-1", decimal: "99.01", minorUnits: 9901 });
  expect(statementEntry({ ...entry, currency: "KWD", amount: "0.010" })).toMatchObject({
    decimal: "0.01",
    minorUnits: 10,
  });
  for (const amount of ["0", "-1", "1e2", "1,234", "0.001"]) expect(statementEntry({ ...entry, amount })).toBeNull();
  expect(statementEntry({ ...entry, date: "2026-02-30" })).toBeNull();
  expect([0, 1, 2].map(matchStatus)).toEqual(["none", "exact", "ambiguous"]);
});
