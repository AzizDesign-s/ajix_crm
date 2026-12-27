import { z } from "zod";
export const productCostCurrency = z.enum(["AED", "SAR", "USD", "EUR", "GBP", "INR", "QAR", "KWD", "BHD", "OMR"]);
export const productCostAmount = z.string().regex(/^[0-9]{1,12}(\.[0-9]{1,3})?$/u);
export const productCost = z.object({
  unitCost: productCostAmount.nullable(),
  costCurrency: productCostCurrency.nullable(),
  productCurrency: productCostCurrency,
  revision: z.uuid().nullable(),
  canEdit: z.boolean(),
});
export type ProductCost = z.infer<typeof productCost>;
export type ProductCostStatus = "" | "saved" | "unchanged" | "conflict" | "invalid" | "failed";

export function productCostDisplay(amount: string, currency: string) {
  const [whole, fraction = ""] = amount.split(".");
  const digits = ["KWD", "BHD", "OMR"].includes(currency) ? 3 : 2;
  return whole + "." + fraction.padEnd(digits, "0").slice(0, digits);
}
