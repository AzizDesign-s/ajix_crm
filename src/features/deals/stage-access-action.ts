"use server";
import { getTranslations } from "next-intl/server";
import { z } from "zod";
import { ActionError, parseInput, runAction } from "@/lib/actions";
import { getWorkspace } from "@/lib/auth/workspace";
import { canWrite } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";

const input = z.object({ stage: z.uuid(), roles: z.array(z.uuid()).max(50).nullable() }).strict();

export async function saveStageAccess(raw: unknown) {
  return runAction(async () => {
    const ctx = await getWorkspace();
    const t = await getTranslations("stageAccess");
    if (!canWrite(ctx, "pipelines.manage")) throw new ActionError(t("failed"), "forbidden");
    const data = parseInput(input, raw);
    const result = await (
      await createClient()
    ).rpc("workspace_stage_access", {
      p_org: ctx.organization.id,
      p_operation: "save",
      p_stage: data.stage,
      p_roles: data.roles,
    });
    if (result.error) throw new ActionError(t("failed"), "unavailable");
    return undefined;
  });
}
