import { z } from "zod";

const nonnegative = z.int().nonnegative();
export const fullSeatImpactSchema = z.object({
  kind: z.enum(["increase", "reduce_at_renewal"]),
  quantity: z.int().min(1).max(100000),
  current_active: nonnegative,
  current_reserved: nonnegative,
  effective_limit: nonnegative.nullable(),
  projected_limit: nonnegative.nullable(),
  projected_shortfall: nonnegative.nullable(),
  renewal_at: z.iso.datetime({ offset: true }).nullable(),
  currency: z.string().regex(/^[A-Z]{3}$/),
  pricing: z.literal("quote_required"),
  projection_state: z.enum(["renewal_unavailable", "no_numeric_limit", "exceeds_limit", "illustrative"]),
});
export type FullSeatImpact = z.infer<typeof fullSeatImpactSchema>;
