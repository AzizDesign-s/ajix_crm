import { z } from "zod";
const instant = z.iso.datetime({ offset: true });
export const requests = z
  .array(
    z.object({
      id: z.uuid(),
      request_kind: z.enum(["increase", "reduce_at_renewal"]),
      quantity: z.int().min(1).max(100000),
      renewal_at: instant.nullable(),
      status: z.enum(["pending", "cancelled", "reviewed", "declined"]),
      requested_at: instant,
      resolved_at: instant.nullable(),
    }),
  )
  .max(20);
export type Requests = z.infer<typeof requests>;
