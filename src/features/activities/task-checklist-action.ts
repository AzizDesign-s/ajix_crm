"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getWorkspace } from "@/lib/auth/workspace";
import { canWrite } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";

export async function saveTaskChecklist(task: string, item: string | null, _state: string, form: FormData) {
  const ctx = await getWorkspace();
  if (
    !canWrite(ctx, "activities.update") ||
    !z.uuid().safeParse(task).success ||
    !z.uuid().nullable().safeParse(item).success
  )
    return "failed";
  const label = item === null ? z.string().trim().min(1).max(180).safeParse(form.get("label")) : null;
  const completed = item === null ? null : z.enum(["yes", "no"]).safeParse(form.get("completed"));
  if ((label && !label.success) || (completed && !completed.success)) return "failed";
  const { error } = await (
    await createClient()
  ).rpc("update_workspace_task_checklist", {
    p_org: ctx.organization.id,
    p_task: task,
    p_item: item,
    p_label: label?.success ? label.data : null,
    p_completed: completed?.success ? completed.data === "yes" : null,
  });
  if (error) return "failed";
  revalidatePath("/[locale]/app/activities/[id]/checklist", "page");
  return "saved";
}
