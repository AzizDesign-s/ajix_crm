import { z } from "zod";
export const entitlementHistory = z
  .array(
    z.object({
      id: z.uuid(),
      module_key: z.string(),
      name: z.string(),
      name_ar: z.string().nullable(),
      action: z.enum(["activated", "deactivated", "entitlement_granted", "entitlement_revoked", "entitlement_cleared"]),
      created_at: z.iso.datetime({ offset: true }),
    }),
  )
  .max(25);
