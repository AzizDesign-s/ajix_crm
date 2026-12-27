"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { resolveWorkspace } from "@/lib/auth/workspace";
import { can, canWrite } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";

export type BranchActionStatus = "" | "saved" | "unchanged" | "conflict" | "unavailable" | "failed";
export async function saveLeadBranch(
  org: string,
  id: string,
  revision: number,
  _previous: BranchActionStatus,
  form: FormData,
): Promise<BranchActionStatus> {
  const proposed = form.get("branch");
  if (
    !z.uuid().safeParse(id).success ||
    !Number.isInteger(revision) ||
    revision < 0 ||
    revision > 2147483647 ||
    !(proposed === "" || z.uuid().safeParse(proposed).success)
  )
    return "failed";
  const workspace = await resolveWorkspace();
  if (
    !workspace.ok ||
    workspace.ctx.organization.id !== org ||
    !can(workspace.ctx, "leads.read") ||
    !can(workspace.ctx, "team.read") ||
    !canWrite(workspace.ctx, "leads.update")
  )
    return "failed";
  const db = await createClient();
  const { data, error } = await db.rpc("set_workspace_lead_branch", {
    p_org: workspace.ctx.organization.id,
    p_lead: id,
    p_expected: revision,
    p_branch: proposed === "" ? null : proposed,
  });
  if (error) return "failed";
  if (data === "saved") {
    revalidatePath("/[locale]/app/leads/" + id, "page");
    revalidatePath("/[locale]/app/branches", "page");
  }
  return data === "saved" || data === "unchanged" || data === "conflict" || data === "unavailable" ? data : "failed";
}
