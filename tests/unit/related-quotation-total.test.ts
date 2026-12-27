import { describe, expect, it } from "vitest";
import { relatedQuotationTotal } from "@/features/deals/related-quotation-total";
import { formatCurrency } from "@/lib/utils";

describe("related quotation totals", () => {
  it("uses the quotation currency rather than the linked deal currency", () => {
    for (const locale of ["en", "ar"]) {
      expect(relatedQuotationTotal("250.50", "USD", locale)).toBe(formatCurrency("250.50", "USD", locale));
      expect(relatedQuotationTotal("250.50", "USD", locale)).not.toBe(formatCurrency("250.50", "AED", locale));
    }
  });

  it("distinguishes missing totals and currency from a genuine zero", () => {
    expect(relatedQuotationTotal(undefined, "USD", "en")).toBe(formatCurrency(undefined, undefined, "en"));
    expect(relatedQuotationTotal(null, "USD", "en")).toBe(formatCurrency(undefined, undefined, "en"));
    expect(relatedQuotationTotal(0, "", "en")).toBe(formatCurrency(undefined, undefined, "en"));
    expect(relatedQuotationTotal(0, "USD", "en")).toBe(formatCurrency(0, "USD", "en"));
  });
});
