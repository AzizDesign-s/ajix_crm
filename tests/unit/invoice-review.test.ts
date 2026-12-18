import { describe, expect, it } from "vitest";
import { verifyInvoiceSettlement } from "@/features/platform/invoice-review-model";

describe("invoice settlement", () => {
  const invoice = { total: "100.00", amount_paid: "0.30", credit_total: "10.00", balance_due: "89.70" };
  const payments = [{ amount: 0.1 }, { amount: 0.2 }];
  const credits = [{ amount: 10 }];
  it("reconciles complete history in integer cents", () => {
    expect(verifyInvoiceSettlement(invoice, payments, credits, { payments: 2, credits: 1 })).toBe("matches");
  });
  it("separates disagreement from truncated or unavailable history", () => {
    expect(verifyInvoiceSettlement(invoice, payments, credits, { payments: 3, credits: 1 })).toBe("incomplete");
    expect(verifyInvoiceSettlement(invoice, payments, credits, { payments: null, credits: 1 })).toBe("incomplete");
    expect(
      verifyInvoiceSettlement({ ...invoice, balance_due: "90.00" }, payments, credits, { payments: 2, credits: 1 }),
    ).toBe("mismatch");
  });
});
