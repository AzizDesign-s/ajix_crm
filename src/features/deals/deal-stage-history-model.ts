import { z } from "zod";
import { can, fieldAccess, type WorkspaceContext } from "@/lib/permissions";
export const DEAL_STAGE_HISTORY_LIMIT = 50;
export function dealStageHistoryTarget(ctx: WorkspaceContext, id: string) {
  if (
    !can(ctx, "deals.read") ||
    ["id", "pipeline_id", "stage_id", "status", "updated_at"].some(
      (field) => fieldAccess(ctx, "deal", field) === "hidden",
    )
  )
    return null;
  const target = z
    .object({ organizationId: z.uuid(), id: z.uuid() })
    .safeParse({ organizationId: ctx.organization.id, id });
  return target.success ? target.data : null;
}
const events = z
  .array(
    z.object({
      id: z.uuid(),
      from_stage_id: z.uuid().nullable(),
      to_stage_id: z.uuid(),
      to_status: z.enum(["open", "won", "lost"]),
      changed_by: z.uuid().nullable(),
      changed_at: z.iso.datetime({ offset: true }),
    }),
  )
  .max(DEAL_STAGE_HISTORY_LIMIT + 1);
export function dealStageHistorySnapshot(raw: unknown) {
  const parsed = events.safeParse(raw);
  if (!parsed.success) return null;
  return {
    rows: parsed.data.slice(0, DEAL_STAGE_HISTORY_LIMIT),
    limited: parsed.data.length > DEAL_STAGE_HISTORY_LIMIT,
  };
}
