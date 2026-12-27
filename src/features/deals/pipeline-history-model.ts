import { z } from "zod";
import { dealStageHistoryTarget } from "./deal-stage-history-model";
import { fieldAccess, type WorkspaceContext } from "@/lib/permissions";
export const PIPELINE_HISTORY_LIMIT = 20;
export function pipelineHistoryTarget(ctx: WorkspaceContext, pipelineId: string) {
  if (fieldAccess(ctx, "deal", "name") === "hidden") return null;
  return dealStageHistoryTarget(ctx, pipelineId);
}
const rows = z
  .array(
    z.object({
      id: z.uuid(),
      deal_id: z.uuid(),
      from_stage_id: z.uuid().nullable(),
      to_stage_id: z.uuid(),
      to_status: z.enum(["open", "won", "lost"]),
      changed_at: z.iso.datetime({ offset: true }),
      deals: z.object({ id: z.uuid(), name: z.string(), pipeline_id: z.uuid(), deleted_at: z.null() }),
    }),
  )
  .max(PIPELINE_HISTORY_LIMIT + 1);
export function pipelineHistorySnapshot(raw: unknown, pipeline: string) {
  const result = rows.safeParse(raw);
  if (!result.success || result.data.some((row) => row.deals.id !== row.deal_id || row.deals.pipeline_id !== pipeline))
    return null;
  return { rows: result.data.slice(0, PIPELINE_HISTORY_LIMIT), limited: result.data.length > PIPELINE_HISTORY_LIMIT };
}
