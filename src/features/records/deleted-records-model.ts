import { z } from "zod";

export const restorableTables = ["deals", "products", "activities", "quotations"] as const;
export type RestorableTable = (typeof restorableTables)[number];
export const restoreBlocks = ["owner", "linked", "pipeline", "category", "source", "access"] as const;
export const deletedRecords = z.object({
  total: z.number().int().nonnegative(),
  rows: z.array(
    z.object({
      id: z.uuid(),
      name: z.string().nullable(),
      deleted_at: z.string(),
      blocked: z.enum(restoreBlocks).nullable(),
    }),
  ),
});
