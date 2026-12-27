import "server-only";
import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import { stageAccessSchema, type StageAccess } from "./stage-access-model";

/** Null when limits could not be read. The database still enforces them on every move. */
export const readStageAccess = cache(async (organizationId: string): Promise<StageAccess | null> => {
  const result = await (
    await createClient()
  ).rpc("workspace_stage_access", {
    p_org: organizationId,
    p_operation: "read",
  });
  const parsed = stageAccessSchema.safeParse(result.error ? null : result.data);
  return parsed.success ? parsed.data : null;
});

export async function closedStages(organizationId: string) {
  return (await readStageAccess(organizationId))?.closed ?? [];
}
