import { z } from "zod";
import { can, scopeOf, type WorkspaceContext } from "@/lib/permissions";
const count = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER);
export function unitWorkloadAccess(ctx: WorkspaceContext) {
  const team = scopeOf(ctx, "team.read"),
    activities = scopeOf(ctx, "activities.read");
  return (
    can(ctx, "team.read") &&
    can(ctx, "activities.read") &&
    (team === "all" || team === "team") &&
    (activities === "all" || activities === "team") &&
    ((team === "all" && activities === "all") || Boolean(ctx.membership.team_id))
  );
}
export const unitWorkloadRows = z
  .strictObject({
    scope: z.enum(["all", "team"]),
    more: z.boolean(),
    rows: z
      .array(
        z.strictObject({
          id: z.uuid(),
          kind: z.enum(["team", "department"]),
          name: z.string(),
          pending: count,
          overdue: count.nullable(),
          completed: count.nullable(),
        }),
      )
      .max(100),
  })
  .refine((v) => v.scope !== "team" || v.rows.every((r) => r.kind === "team"));
