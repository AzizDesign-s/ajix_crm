"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getWorkspace } from "@/lib/auth/workspace";
import { createClient } from "@/lib/supabase/server";

export async function saveWorkspaceWelcome(
  expectedOrg: string,
  expectedUser: string,
  _previous: string,
  form: FormData,
) {
  const state = z.enum(["pending", "skipped", "completed"]).safeParse(form.get("status"));
  if (!state.success) return "failed";
  const ctx = await getWorkspace();
  if (expectedOrg !== ctx.organization.id || expectedUser !== ctx.userId) return "failed";
  const { error } = await (
    await createClient()
  ).rpc("set_workspace_employee_welcome", { p_org: ctx.organization.id, p_status: state.data });
  if (error) return "failed";
  revalidatePath("/[locale]/app/profile", "page");
  revalidatePath("/[locale]/app", "page");
  return "saved";
}
