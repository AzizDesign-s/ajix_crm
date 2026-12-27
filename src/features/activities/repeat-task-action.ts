"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { resolveWorkspace } from "@/lib/auth/workspace";
import { canWrite } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { calendarWallTime } from "@/features/calendar/calendar-time";

export async function repeatWorkspaceTask(
  organizationId: string,
  taskId: string,
  _prior: string,
  form: FormData,
): Promise<string> {
  const work = await resolveWorkspace();
  if (
    !work.ok ||
    work.ctx.organization.id !== organizationId ||
    !canWrite(work.ctx, "activities.create") ||
    !z.uuid().safeParse(taskId).success
  )
    return "failed";
  const input = form.get("due");
  const due = typeof input === "string" ? calendarWallTime(input, work.ctx.organization.timezone) : null;
  if (!due || Date.parse(due) <= Date.now()) return "invalid";
  const { data, error } = await (
    await createClient()
  ).rpc("workspace_repeat_task", { p_org: organizationId, p_original: taskId, p_due: due });
  if (error) return error.code === "22023" ? "invalid" : "failed";
  revalidatePath("/[locale]/app/activities", "page");
  revalidatePath("/[locale]/app/my-day", "page");
  revalidatePath("/[locale]/app/calendar", "page");
  return data === "created" || data === "already_created" ? data : "failed";
}
