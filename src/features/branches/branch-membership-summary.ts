import { z } from "zod";

export const branchMembershipSummary = z.object({
  scope: z.enum(["own", "team", "all"]),
  branches: z.array(z.object({ branchId: z.uuid(), activeMembers: z.number().int().nonnegative() })).max(100),
  unassigned: z.number().int().nonnegative().nullable(),
  hasMore: z.boolean(),
});
export type BranchMembershipSummary = z.infer<typeof branchMembershipSummary>;
