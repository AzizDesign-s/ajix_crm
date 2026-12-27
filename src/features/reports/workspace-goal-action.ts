"use server";

import { getTranslations } from "next-intl/server";
import { z } from "zod";
import { ActionError, parseInput, runAction } from "@/lib/actions";
import { getWorkspace } from "@/lib/auth/workspace";
import { canWrite } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { goalInput } from "./workspace-goal-model";

async function manager(org: string) {
  const ctx = await getWorkspace();
  const t = await getTranslations("workspaceGoals");
  if (ctx.organization.id !== org || !canWrite(ctx, "settings.manage") || !canWrite(ctx, "team.manage"))
    throw new ActionError(t("failed"), "forbidden");
  return t;
}

export async function saveWorkspaceGoal(input: unknown) {
  return runAction(async () => {
    const { org, ...goal } = parseInput(goalInput, input);
    const t = await manager(org);
    const { error } = await (await createClient()).rpc("set_workspace_goal", { p_org: org, p_goal: goal });
    if (error) throw new ActionError(t("failed"), "forbidden");
    return undefined;
  });
}

export async function removeWorkspaceGoal(input: unknown) {
  return runAction(async () => {
    const { org, id } = parseInput(z.strictObject({ org: z.uuid(), id: z.uuid() }), input);
    const t = await manager(org);
    const { error } = await (await createClient()).rpc("remove_workspace_goal", { p_org: org, p_id: id });
    if (error) throw new ActionError(t("failed"), "forbidden");
    return undefined;
  });
}
