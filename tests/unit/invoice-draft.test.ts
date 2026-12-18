import { describe, expect, it } from "vitest";
import { invoiceDraftSchema } from "@/features/platform/invoice-draft";

const fixture = {
  organization_id: "bf914628-e644-400c-84a7-d8e78cf39001",
  currency: "AED",
  issue_date: "2026-12-18",
  due_date: "2027-01-01",
  notes: "QA",
  items: [
    { description: "CRM test line", quantity: "1.125", unit_price: "149.00", discount_amount: "0", tax_rate: "5" },
  ],
};

describe("invoice draft validation", () => {
  it("accepts a new draft or an existing draft ID but never issues it", () => {
    const out = invoiceDraftSchema.parse(fixture);
    expect(out.issue).toBe(false);
    const existing = invoiceDraftSchema.parse({ ...fixture, id: "3d16d0c4-2a41-4d8c-b353-d072849f0671" });
    expect(existing.id).toBeTruthy();
    expect(invoiceDraftSchema.safeParse({ ...fixture, issue: true }).success).toBe(false);
  });
  it("requires a recipient and an ordered, real date pair", () => {
    for (const patch of [
      { organization_id: "" },
      { due_date: "2026-12-17" },
      { issue_date: "2026-02-30" },
      { due_date: "" },
    ]) {
      expect(invoiceDraftSchema.safeParse({ ...fixture, ...patch }).success).toBe(false);
    }
  });
  it("rejects discounts above the subtotal and precision PostgreSQL would silently round", () => {
    for (const patch of [
      { discount_amount: "200" },
      { quantity: "0.0001" },
      { discount_amount: "0.001" },
      { tax_rate: "101" },
    ]) {
      expect(invoiceDraftSchema.safeParse({ ...fixture, items: [{ ...fixture.items[0], ...patch }] }).success).toBe(
        false,
      );
    }
  });
  it("allows an explicitly free line but rejects missing input and totals too large for the database", () => {
    expect(
      invoiceDraftSchema.safeParse({ ...fixture, items: [{ ...fixture.items[0], unit_price: "0" }] }).success,
    ).toBe(true);
    expect(
      invoiceDraftSchema.safeParse({ ...fixture, items: [{ ...fixture.items[0], unit_price: undefined }] }).success,
    ).toBe(false);
    expect(
      invoiceDraftSchema.safeParse({
        ...fixture,
        items: [{ ...fixture.items[0], quantity: "100000", unit_price: "999999999" }],
      }).success,
    ).toBe(false);
  });
});
