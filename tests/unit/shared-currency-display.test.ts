import { describe, expect, it } from "vitest";
import { formatCurrency } from "@/lib/utils";

describe("shared localized currency display", () => {
  it.each(["en", "ar"])("keeps existing AED precision in %s", (locale) => {
    const intl = locale === "ar" ? "ar-AE" : "en-AE";
    const expected = new Intl.NumberFormat(intl, {
      style: "currency",
      currency: "AED",
      minimumFractionDigits: 2,
    }).format(23.45);
    expect(formatCurrency("23.45", "AED", locale)).toBe(expected);
  });
  it.each(["KWD", "BHD", "OMR"])("retains three-decimal minor units for %s", (currency) => {
    for (const locale of ["en", "ar"]) {
      const intl = locale === "ar" ? "ar-AE" : "en-AE";
      const expected = new Intl.NumberFormat(intl, { style: "currency", currency, minimumFractionDigits: 3 }).format(
        23.456,
      );
      expect(formatCurrency("23.456", currency, locale)).toBe(expected);
    }
  });
  it("retains the compact whole amount presentation and distinguishes absent values", () => {
    const expected = new Intl.NumberFormat("en-AE", {
      style: "currency",
      currency: "AED",
      minimumFractionDigits: 0,
    }).format(0);
    expect(formatCurrency(0)).toBe(expected);
    expect(formatCurrency(null)).toBe("-");
    expect(formatCurrency("   ")).toBe("-");
    expect(formatCurrency("not a value")).toBe("-");
    expect(formatCurrency(10, "invalid")).toBe("-");
  });
});
