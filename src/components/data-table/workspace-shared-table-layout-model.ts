import { z } from "zod";
import { recordDensities } from "./record-column-visibility-model";

export const sharedTableEntity = z.enum(["leads", "contacts", "deals", "companies", "products"]);
const columns = {
  leads: [
    "contact",
    "status_name",
    "source_name",
    "priority",
    "score",
    "estimated_value",
    "owner_name",
    "next_follow_up_at",
    "created_at",
  ],
  contacts: ["company_name", "email", "phone", "owner_name", "created_at"],
  deals: ["stage_name", "value", "weighted", "expected_close_date", "contact_name", "owner_name"],
  companies: ["industry", "segment", "size_range", "contacts_count", "annual_revenue", "owner_name"],
  products: ["sku", "item_type", "unit_price", "unit", "tax_label", "status"],
} as const;

export function parseSharedTableLayout(entity: z.infer<typeof sharedTableEntity>, input: unknown) {
  const allowed = columns[entity];
  const ids = z
    .array(z.enum(allowed))
    .max(allowed.length)
    .refine((items) => new Set(items).size === items.length);
  return z.strictObject({ order: ids, hidden: ids, density: z.enum(recordDensities) }).safeParse(input);
}
