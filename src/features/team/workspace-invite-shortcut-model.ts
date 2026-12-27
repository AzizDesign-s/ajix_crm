import { can, canWrite, scopeOf, type WorkspaceContext } from "@/lib/permissions";
export function workspaceInviteShortcut(
  ctx: Pick<WorkspaceContext, "permissions" | "role" | "modules" | "accessLevel" | "membership">,
  aal: string | null | undefined,
) {
  const scope = scopeOf(ctx, "team.manage");
  return aal === "aal2" &&
    can(ctx, "team.read") &&
    canWrite(ctx, "team.manage") &&
    (scope === "all" || (scope === "team" && Boolean(ctx.membership.team_id)))
    ? "/app/team/bulk-invitations"
    : null;
}
