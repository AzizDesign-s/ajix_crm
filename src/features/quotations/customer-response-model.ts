import { z } from "zod";

const amount = z.coerce.number().finite();
const day = z.iso.date().nullable();

/** What a customer sees before answering. Strict on purpose: anything else the database might return is refused. */
export const customerQuotation = z.strictObject({
  quote_number: z.string().min(1).max(80),
  version_no: z.number().int().positive(),
  title: z.string().max(500).nullable(),
  currency: z.string().regex(/^[A-Z]{3}$/),
  organization: z.string().max(300),
  issue_date: day,
  valid_until: day,
  terms: z.string().nullable(),
  customer_notes: z.string().nullable(),
  subtotal: amount,
  discount_total: amount,
  tax_total: amount,
  total: amount,
  items: z
    .array(
      z.strictObject({
        name: z.string(),
        description: z.string().nullable(),
        quantity: amount,
        unit: z.string().nullable(),
        unit_price: amount,
        discount_percent: amount,
        line_total: amount,
      }),
    )
    .max(500),
});
export type CustomerQuotation = z.infer<typeof customerQuotation>;
