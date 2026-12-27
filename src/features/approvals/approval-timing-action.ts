"use server";

import { getTranslations } from "next-intl/server";
import { z } from "zod";
import { ActionError, parseInput, runAction } from "@/lib/actions";
import { getWorkspace } from "@/lib/auth/workspace";
import { canWrite } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { approvalTiming } from "./approval-timing-model";

export async function saveApprovalTiming(input: unknown) {
  return runAction(async () => {
    const t = await getTranslations("approvalTiming");
    const d = parseInput(approvalTiming.extend({ org: z.uuid() }), input);
    const ctx = await getWorkspace();
    if (ctx.organization.id !== d.org || !canWrite(ctx, "settings.manage"))
      throw new ActionError(t("failed"), "forbidden");
    const { error } = await (
      await createClient()
    ).rpc("workspace_approval_timing", {
      p_org: d.org,
      p_save: true,
      p_remind: d.remind_hours,
      p_deadline: d.deadline_hours,
    });
    if (error) throw new ActionError(t("failed"), "forbidden");
    return undefined;
  });
}
