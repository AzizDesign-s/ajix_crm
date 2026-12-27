import { can, canWrite, type WorkspaceContext } from "@/lib/permissions";

export function workspaceSecurityAccess(ctx: WorkspaceContext) {
  return {
    support: can(ctx, "settings.manage"),
    canChangeSupport: canWrite(ctx, "settings.manage"),
    audit: can(ctx, "audit.read"),
  };
}
export function currentSessionAssurance(value: unknown) {
  return value === "aal2" ? "aal2" : value === "aal1" ? "aal1" : "unknown";
}
export function workspaceSupportCounts(
  active: { count: number | null; error: unknown },
  pending: { count: number | null; error: unknown },
) {
  if (active.error || pending.error || active.count === null || pending.count === null) return null;
  return { active: active.count, pending: pending.count };
}
