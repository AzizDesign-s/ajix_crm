"use server";

import { z } from "zod";
import { calendarWallTime } from "@/features/calendar/calendar-time";
import { ActionError, parseInput, runAction, unwrap } from "@/lib/actions";
import { getWorkspace } from "@/lib/auth/workspace";
import { can } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { reminderTimeAllowed, taskReminder } from "./task-reminder-model";

const input = z.object({ task: z.uuid(), at: z.string().max(40).nullable() });

/** Saves the signed-in person's own reminder, or removes it when no time is given. */
export async function saveTaskReminder(raw: unknown) {
  return runAction(async () => {
    const { task, at } = parseInput(input, raw);
    const ctx = await getWorkspace();
    if (!can(ctx, "activities.read")) throw new ActionError("You cannot open this task.", "forbidden");
    let time: string | null = null;
    if (at !== null) {
      try {
        time = calendarWallTime(at, ctx.organization.timezone);
      } catch {
        time = null;
      }
      if (!reminderTimeAllowed(time)) throw new ActionError("Choose a future time within one year.", "invalid_time");
    }
    return taskReminder.parse(
      unwrap(
        await (
          await createClient()
        ).rpc("workspace_task_reminder", {
          p_org: ctx.organization.id,
          p_task: task,
          p_operation: time ? "save" : "clear",
          p_at: time,
        }),
        "taskReminder",
      ),
    );
  });
}
