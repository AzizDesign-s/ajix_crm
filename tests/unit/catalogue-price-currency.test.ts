import { describe, expect, it } from "vitest";
import { cataloguePriceIn } from "@/features/quotations/list-price-model";

describe("catalogue price in a document currency", () => {
  it("uses the price only when the currencies match", () => {
    expect(cataloguePriceIn("AED", { price: 8900, currency: "AED" })).toBe(8900);
    expect(cataloguePriceIn("AED", { price: 0, currency: "AED" })).toBe(0);
  });
  it("never relabels a price from another currency", () => {
    expect(cataloguePriceIn("USD", { price: 8900, currency: "AED" })).toBeNull();
    expect(cataloguePriceIn("USD", undefined)).toBeNull();
  });
});
