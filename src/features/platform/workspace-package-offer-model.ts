import { z } from "zod";
const price = z
  .string()
  .regex(/^\d{1,12}(\.\d{1,2})?$/)
  .nullable();
const version = z.strictObject({
  id: z.uuid(),
  name: z.string().min(1).max(200),
  version: z.int().positive(),
  currency: z.string().regex(/^[A-Z]{3}$/),
  monthly_price: price,
  annual_price: price,
  user_limit: z.int().positive().nullable(),
  storage_limit_mb: z.int().positive().nullable(),
  trial_days: z.int().min(0).max(365),
  modules: z
    .array(z.strictObject({ key: z.string().min(1).max(100), inclusion: z.enum(["included", "optional"]) }))
    .max(100),
});
export const workspaceOfferComparison = z.strictObject({
  current: version.nullable(),
  offers: z.array(version).max(50),
});
export type WorkspaceOfferComparison = z.infer<typeof workspaceOfferComparison>;
export type WorkspaceOfferVersion = z.infer<typeof version>;
export function selectedWorkspaceOffer(data: WorkspaceOfferComparison, id: string) {
  return data.offers.find((offer) => offer.id === id) ?? data.offers[0] ?? null;
}
