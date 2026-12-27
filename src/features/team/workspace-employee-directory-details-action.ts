"use server";

import { revalidatePath } from "next/cache";
import { getWorkspace } from "@/lib/auth/workspace";
import { canWrite } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { employeeDirectoryDetailsInput } from "./workspace-employee-directory-details-model";

export async function saveEmployeeDirectoryDetails(form: FormData) {
  const ctx = await getWorkspace();
  if (!canWrite(ctx, "team.manage")) return "failed";
  const parsed = employeeDirectoryDetailsInput.safeParse(Object.fromEntries(form));
  if (!parsed.success) return "invalid";
  const { employee, revision, ...patch } = parsed.data;
  const result = await (
    await createClient()
  ).rpc("workspace_save_employee_directory_details", {
    p_org: ctx.organization.id,
    p_member: employee,
    p_patch: patch,
    p_revision: revision,
  });
  if (result.error?.code === "23505") return "duplicate";
  if (result.error?.code === "40001" || result.error?.code === "55P03") return "conflict";
  if (result.error) return "failed";
  revalidatePath("/[locale]/app/team/[id]", "page");
  return "saved";
}
