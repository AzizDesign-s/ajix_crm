import { z } from "zod";

export const branchLeadCounts = z.object({
  scope: z.enum(["own", "team", "all"]),
  branches: z
    .array(
      z.object({
        branchId: z.uuid(),
        activeLeads: z.number().int().nonnegative(),
        ownerLeads: z.number().int().nonnegative().default(0),
      }),
    )
    .max(100),
  unassigned: z.number().int().nonnegative().nullable(),
  /** Leads that neither have a branch nor an owner with one. */
  withoutAny: z.number().int().nonnegative().nullish(),
  hasMore: z.boolean(),
});
export type BranchLeadCounts = z.infer<typeof branchLeadCounts>;
