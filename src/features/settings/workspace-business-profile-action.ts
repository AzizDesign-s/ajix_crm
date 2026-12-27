"use server";

import { revalidatePath } from "next/cache";
import { businessProfileInput } from "./workspace-business-profile-model";
import { getWorkspace } from "@/lib/auth/workspace";
import { canWrite } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";

export async function saveWorkspaceBusinessProfile(form: FormData) {
  const ctx = await getWorkspace();
  if (!canWrite(ctx, "settings.manage")) return "failed";
  const fields = businessProfileInput.safeParse(Object.fromEntries(form));
  if (!fields.success) return "invalid";
  const { revision, ...patch } = fields.data;
  const { error } = await (
    await createClient()
  ).rpc("update_workspace_business_profile_revision", {
    p_org: ctx.organization.id,
    p_patch: patch,
    p_expected_revision: revision,
  });
  if (error?.code === "40001" || error?.code === "55P03") return "conflict";
  if (error) return "failed";
  revalidatePath("/[locale]/app/settings/[[...section]]", "page");
  return "saved";
}
