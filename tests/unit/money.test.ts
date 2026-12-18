import { describe, expect, it } from "vitest";
import { computeDocument, computeInvoice, computeLine, isValidMoney } from "@/lib/money";

describe("money", () => {
  it("computes a VAT line with percentage discount", () => {
    const r = computeLine({ quantity: 3, unitPrice: "199.99", discountPercent: 10, taxRate: 5 });
    expect(r.subtotal).toBe("599.97");
    expect(r.discount).toBe("60.00"); // 59.997 → 60.00
    expect(r.tax).toBe("27.00"); // 539.97 × 5% = 26.9985 → 27.00
    expect(r.total).toBe("566.97");
  });

  it("rounds half away from zero once, avoiding float error", () => {
    expect(computeLine({ quantity: 1, unitPrice: "0.125" }).subtotal).toBe("0.13");
    expect(computeLine({ quantity: "0.1", unitPrice: "0.2" }).subtotal).toBe("0.02");
    expect(computeLine({ quantity: 3, unitPrice: "0.1", taxRate: 0 }).total).toBe("0.30");
  });

  it("does not tax zero-rated or exempt lines", () => {
    expect(computeLine({ quantity: 1, unitPrice: 100, taxRate: 5, taxCategory: "zero_rated" }).tax).toBe("0.00");
    expect(computeLine({ quantity: 1, unitPrice: 100, taxRate: 5, taxCategory: "exempt" }).total).toBe("100.00");
  });

  it("sums document totals from rounded lines", () => {
    const d = computeDocument([
      { quantity: 1, unitPrice: "10.005", taxRate: 5 },
      { quantity: 2, unitPrice: "4.50", discountPercent: 50, taxRate: 5 },
    ]);
    expect(d).toEqual({ subtotal: "19.01", discount: "4.50", tax: "0.73", total: "15.24" });
  });

  it("computes invoices with fixed-amount discounts like save_invoice()", () => {
    const d = computeInvoice([{ quantity: 1, unitPrice: "1000", discountAmount: "100", taxRate: 5 }]);
    expect(d).toEqual({ subtotal: "1000.00", discount: "100.00", tax: "45.00", total: "945.00" });
  });

  it("validates money input", () => {
    expect(isValidMoney("12.50")).toBe(true);
    expect(isValidMoney("1.234")).toBe(false);
    expect(isValidMoney("-1")).toBe(false);
  });
});
