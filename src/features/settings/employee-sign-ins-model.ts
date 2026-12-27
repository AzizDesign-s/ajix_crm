import { z } from "zod";
import { can, type WorkspaceContext } from "@/lib/permissions";

export const employeeSignIns = z.object({
  total: z.number().int().nonnegative(),
  /** People left out because their account also belongs to another workspace. */
  shared: z.number().int().nonnegative(),
  rows: z
    .array(z.object({ user_id: z.uuid(), at: z.string(), device: z.string().nullable(), new_device: z.boolean() }))
    .max(100),
});
export const canSeeEmployeeSignIns = (ctx: WorkspaceContext) => can(ctx, "audit.read") && can(ctx, "team.read");
