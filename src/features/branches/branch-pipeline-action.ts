"use server";

import { getTranslations } from "next-intl/server";
import { z } from "zod";
import { ActionError, parseInput, runAction } from "@/lib/actions";
import { getWorkspace } from "@/lib/auth/workspace";
import { canWrite } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";

export async function saveBranchPipeline(input: unknown) {
  return runAction(async () => {
    const d = parseInput(z.strictObject({ branch: z.uuid(), pipeline: z.uuid().nullable() }), input);
    const t = await getTranslations("branchPipelines");
    const ctx = await getWorkspace();
    if (!canWrite(ctx, "team.manage") || !canWrite(ctx, "pipelines.manage"))
      throw new ActionError(t("error"), "forbidden");
    const { error } = await (
      await createClient()
    ).rpc("set_workspace_branch_pipeline", {
      p_org: ctx.organization.id,
      p_branch: d.branch,
      p_pipeline: d.pipeline,
    });
    if (error) throw new ActionError(t("error"), "rule");
    return undefined;
  });
}
