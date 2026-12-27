"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { calendarWallTime } from "@/features/calendar/calendar-time";
import { ActionError, parseInput, runAction, unwrap } from "@/lib/actions";
import { getWorkspace } from "@/lib/auth/workspace";
import { canWrite } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";

const input = z.object({
  parent: z.uuid(),
  subject: z.string().trim().min(2).max(300),
  due: z.string().max(40).optional(),
});

export async function createSubtask(raw: unknown) {
  return runAction(async () => {
    const { parent, subject, due } = parseInput(input, raw);
    const ctx = await getWorkspace();
    if (!canWrite(ctx, "activities.create") || !canWrite(ctx, "activities.update"))
      throw new ActionError("You cannot add subtasks.", "forbidden");
    let at: string | null = null;
    if (due) {
      try {
        at = calendarWallTime(due, ctx.organization.timezone);
      } catch {
        at = null;
      }
      if (!at) throw new ActionError("Enter a valid due time.", "invalid_time");
    }
    const result = await (
      await createClient()
    ).rpc("workspace_create_subtask", {
      p_org: ctx.organization.id,
      p_parent: parent,
      p_subject: subject,
      p_due: at,
    });
    if (result.error?.code === "23514") throw new ActionError("This task cannot take another subtask.", "conflict");
    unwrap(result, "createSubtask");
    revalidatePath("/[locale]/app/activities/[id]", "page");
    return undefined;
  });
}
