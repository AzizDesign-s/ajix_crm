import { z } from "zod";
export const entitlementPreview = z.object({
  before: z.boolean(),
  after: z.boolean(),
  available: z.boolean(),
  included: z.boolean(),
  current_override: z.enum(["grant", "revoke"]).nullable(),
  activation: z.boolean().nullable(),
  prerequisites_missing: z.array(z.object({ name: z.string(), name_ar: z.string().nullable() })),
});
export type EntitlementPreview = z.infer<typeof entitlementPreview>;
