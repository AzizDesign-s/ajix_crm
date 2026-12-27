import { expect, it } from "vitest";
import { productCostAmount, productCostDisplay } from "@/features/products/workspace-product-cost-model";

it("preserves exact amounts and stages the saved scale for that currency without floating-point conversion", () => {
  expect(productCostDisplay("999999999999.990", "AED")).toBe("999999999999.99");
  expect(productCostDisplay("12.345", "KWD")).toBe("12.345");
  expect(productCostDisplay("0.000", "AED")).toBe("0.00");
  expect(productCostAmount.safeParse("1e2").success).toBe(false);
  expect(productCostAmount.safeParse("-1").success).toBe(false);
  expect(productCostAmount.safeParse("12.345").success).toBe(true);
});
