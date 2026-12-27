import { z } from "zod";
export const billingContact = z.object({
  name: z.string(),
  email: z.string(),
  phone: z.string().nullable(),
  address: z.string().nullable(),
  city: z.string().nullable(),
  updated_at: z.string(),
});
export type BillingContact = z.infer<typeof billingContact>;
export const billingContactInput = z.strictObject({
  name: z.string().trim().min(1).max(120),
  email: z.string().trim().max(254).pipe(z.email()),
  phone: z.string().trim().max(40),
  address: z.string().trim().max(500),
  city: z.string().trim().max(120),
});
export const billingContactChange = z.strictObject({ org: z.uuid(), contact: billingContactInput.nullable() });

export const BILLING_HISTORY_PAGE = 25;
export const billingHistory = z.object({
  total: z.number().int().nonnegative(),
  rows: z.array(
    z.object({
      kind: z.enum(["issued", "void", "payment", "credit"]),
      ref: z.uuid(),
      invoice: z.uuid(),
      number: z.string(),
      currency: z.string(),
      amount: z.number(),
      on_date: z.string(),
    }),
  ),
});
export function historyPage(value: string | undefined) {
  const page = Number(value);
  return Number.isSafeInteger(page) && page >= 1 && page <= 4000 ? page : 1;
}
