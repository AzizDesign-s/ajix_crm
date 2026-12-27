import { z } from "zod";

export const branchLeadCounts = z.object({
  scope: z.enum(["own", "team", "all"]),
  branches: z.array(z.object({ branchId: z.uuid(), activeLeads: z.number().int().nonnegative() })).max(100),
  unassigned: z.number().int().nonnegative().nullable(),
  hasMore: z.boolean(),
});
export type BranchLeadCounts = z.infer<typeof branchLeadCounts>;
