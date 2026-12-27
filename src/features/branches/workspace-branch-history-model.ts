import { z } from "zod";
import { auditActorTypes } from "@/features/platform/audit-view-model";
import { can, scopeOf, type WorkspaceContext } from "@/lib/permissions";

export const BRANCH_HISTORY_LIMIT = 20;
export const branchHistoryActions = [
  "workspace.branch_saved",
  "workspace.branch_archived",
  "workspace.branch_restored",
  "workspace.branch_hours_updated",
] as const;
const entry = z.object({
  id: z.uuid(),
  entity_id: z.uuid(),
  action: z.enum(branchHistoryActions),
  actor_type: z.enum(auditActorTypes),
  created_at: z.iso.datetime({ offset: true }),
});
export function branchHistoryOrganization(ctx: WorkspaceContext) {
  if (
    !can(ctx, "team.read") ||
    scopeOf(ctx, "team.read") !== "all" ||
    !can(ctx, "audit.read") ||
    scopeOf(ctx, "audit.read") !== "all"
  )
    return null;
  const org = z.uuid().safeParse(ctx.organization.id);
  return org.success ? org.data : null;
}
export function branchHistorySnapshot(raw: unknown) {
  const parsed = z
    .array(entry)
    .max(BRANCH_HISTORY_LIMIT + 1)
    .safeParse(raw);
  if (!parsed.success) return null;
  return { rows: parsed.data.slice(0, BRANCH_HISTORY_LIMIT), limited: parsed.data.length > BRANCH_HISTORY_LIMIT };
}
