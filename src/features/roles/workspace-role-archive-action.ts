"use server";
import { resolveWorkspace } from "@/lib/auth/workspace";
import { getAccessSummary } from "@/lib/auth/session";
import { canWrite } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { revalidatePath } from "next/cache";
import { roleArchiveInput, roleArchiveResult } from "./workspace-role-archive-model";

export async function archiveWorkspaceRole(input: unknown) {
  const v = roleArchiveInput.safeParse(input);
  if (!v.success) return { status: "invalid" } as const;
  const access = await resolveWorkspace();
  if (!access.ok || !canWrite(access.ctx, "roles.manage") || (await getAccessSummary())?.aal !== "aal2")
    return { status: "unavailable" } as const;
  const r = await (
    await createClient()
  ).rpc("workspace_role_archive", {
    p_org: access.ctx.organization.id,
    p_role: v.data.id,
    p_action: v.data.operation,
    p_expected: v.data.expected,
  });
  const result = roleArchiveResult.safeParse(r.error ? null : r.data);
  if (!result.success) return { status: "unavailable" } as const;
  if (result.data.status === "saved") {
    revalidatePath("/[locale]/app/roles", "page");
    revalidatePath("/[locale]/app/roles/[id]", "page");
    revalidatePath("/[locale]/app/team", "page");
    revalidatePath("/[locale]/app/team/bulk-invitations", "page");
  }
  return result.data;
}
