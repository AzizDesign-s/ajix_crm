import { z } from "zod";
export const transferReferenceSchema = z.object({
  can_submit: z.boolean(),
  rows: z
    .array(
      z.object({
        id: z.uuid(),
        reference: z.string().max(40),
        transfer_on: z.iso.date(),
        status: z.enum(["pending", "reviewed", "declined", "withdrawn"]),
      }),
    )
    .max(15),
});
export type TransferReferenceView = z.infer<typeof transferReferenceSchema>;
