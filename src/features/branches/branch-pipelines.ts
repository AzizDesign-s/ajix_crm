import "server-only";
import { cache } from "react";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";

const model = z.object({ mine: z.uuid().nullable(), branches: z.record(z.string(), z.uuid()) });

/** Null when it could not be read; callers then use the workspace default pipeline. */
export const readBranchPipelines = cache(async (org: string) => {
  const { data, error } = await (await createClient()).rpc("workspace_branch_pipelines", { p_org: org });
  const parsed = model.safeParse(error ? null : data);
  return parsed.success ? parsed.data : null;
});

/** The pipeline asked for, then the person's branch pipeline, then the workspace default. */
export function startingPipeline<T extends { id: string; is_default: boolean }>(
  pipelines: readonly T[],
  requested: string | undefined,
  branch: string | null | undefined,
): T | undefined {
  return (
    pipelines.find((p) => p.id === requested) ??
    pipelines.find((p) => p.id === branch) ??
    pipelines.find((p) => p.is_default) ??
    pipelines[0]
  );
}
