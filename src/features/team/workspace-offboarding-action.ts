"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getWorkspace } from "@/lib/auth/workspace";
import { getAccessSummary } from "@/lib/auth/session";
import { canWrite } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";

export async function completeWorkspaceOffboarding(member: string, _previous: string, form: FormData) {
  const ctx = await getWorkspace();
  if (!ctx.role.is_superuser || !canWrite(ctx, "team.manage") || (await getAccessSummary())?.aal !== "aal2")
    return "failed";
  const source = z.uuid().safeParse(member);
  const recipient = z.uuid().safeParse(form.get("recipient"));
  if (!source.success || !recipient.success || form.get("confirm") !== "yes") return "failed";
  const { error } = await (
    await createClient()
  ).rpc("complete_workspace_offboarding", {
    p_org: ctx.organization.id,
    p_member: source.data,
    p_recipient: recipient.data,
    p_confirm: true,
  });
  if (error) return "failed";
  revalidatePath("/[locale]/app/team", "page");
  return "saved";
}
