import { expect, test } from "vitest";
import { canApplyVerifiedListPrice } from "@/features/quotations/list-price-model";
const expected = { key: "1", product_id: "product", unit_price: "10.00" };
test("allows a fresh price only for the same untouched line and currency", () => {
  expect(canApplyVerifiedListPrice(expected, expected, "AED", "AED")).toBe(true);
  expect(canApplyVerifiedListPrice({ ...expected, unit_price: "12.00" }, expected, "AED", "AED")).toBe(false);
  expect(canApplyVerifiedListPrice({ ...expected, copiedPriceCurrency: "AED" }, expected, "AED", "AED")).toBe(false);
  expect(canApplyVerifiedListPrice({ ...expected, key: "2" }, expected, "AED", "AED")).toBe(false);
  expect(canApplyVerifiedListPrice({ ...expected, product_id: null }, expected, "AED", "AED")).toBe(false);
  expect(canApplyVerifiedListPrice({ ...expected, product_id: "other" }, expected, "AED", "AED")).toBe(false);
  expect(canApplyVerifiedListPrice(expected, expected, "USD", "AED")).toBe(false);
});
