/** Customer avatar access is constrained to the authenticated, usable workspace membership. */
export function workspacePhotoUser(
  summary: { user_id: string } | null,
  workspace: { ok: false } | { ok: true; ctx: { userId: string; accessLevel: "write" | "read" | "none" } },
  write = false,
) {
  if (!summary || !workspace.ok || workspace.ctx.userId !== summary.user_id) return null;
  if (workspace.ctx.accessLevel === "none" || (write && workspace.ctx.accessLevel !== "write")) return null;
  return summary.user_id;
}
export const WORKSPACE_PROFILE_PHOTO_API = "/api/profile/photo";
