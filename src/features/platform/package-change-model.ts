import { z } from "zod";

export const viewSchema = z.object({
  subscription: z.uuid(),
  source: z.uuid().nullable(),
  can_request: z.boolean(),
  offers: z.array(z.object({ id: z.uuid(), name: z.string(), version: z.number().int().positive() })).max(50),
  rows: z
    .array(
      z.object({
        id: z.uuid(),
        offer_name: z.string(),
        offer_version: z.number().int().positive(),
        direction: z.enum(["upgrade", "downgrade"]),
        status: z.enum(["pending", "reviewed", "declined", "cancelled"]),
        created_at: z.string(),
        current_offer: z.boolean(),
      }),
    )
    .max(20),
});
export type PackageChangeView = z.infer<typeof viewSchema>;
export const results = z.enum([
  "requested",
  "duplicate",
  "reviewed",
  "declined",
  "cancelled",
  "not_pending",
  "conflict",
]);
