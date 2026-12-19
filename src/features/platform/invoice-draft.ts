import { z } from "zod";
import { computeInvoice } from "@/lib/money";
import { invoiceSchema, invoiceItemSchema } from "@/lib/validation/schemas";

const limit = 999999999999.99;
const line = invoiceItemSchema.extend({
  quantity: z.coerce.number().positive().max(100000).multipleOf(0.001),
  discount_amount: z.coerce.number().min(0).max(limit).multipleOf(0.01),
  tax_rate: z.coerce.number().min(0).max(100).multipleOf(0.01),
});

export const invoiceDraftSchema = invoiceSchema
  .extend({
    id: z.uuid().optional(),
    issue: z.literal(false).default(false),
    issue_date: z.iso.date(),
    due_date: z.iso.date(),
    items: z.array(line).min(1).max(50),
  })
  .superRefine((draft, ctx) => {
    if (draft.due_date < draft.issue_date) ctx.addIssue({ code: "custom", path: ["due_date"], message: "date_order" });
    const moneyLines = draft.items.map((i) => ({
      quantity: i.quantity,
      unitPrice: i.unit_price,
      discountAmount: i.discount_amount,
      taxRate: i.tax_rate,
    }));
    for (const [index, item] of moneyLines.entries()) {
      const totals = computeInvoice([item]);
      if (item.discountAmount > Number(totals.subtotal))
        ctx.addIssue({ code: "custom", path: ["items", index, "discount_amount"], message: "discount_exceeds_line" });
    }
    if (Object.values(computeInvoice(moneyLines)).some((v) => Math.abs(Number(v)) > limit)) {
      ctx.addIssue({ code: "custom", path: ["items"], message: "invoice_total_too_high" });
    }
  });
