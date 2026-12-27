"use server";
import { revalidatePath } from "next/cache";
import { getWorkspace } from "@/lib/auth/workspace";
import { canWrite, scopeOf } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { teamLifecycleInput, teamLifecycleResult } from "./workspace-team-lifecycle-model";
export async function changeWorkspaceTeam(input: unknown) {
  const r = teamLifecycleInput.safeParse(input);
  if (!r.success) return { status: "invalid" } as const;
  const ctx = await getWorkspace(),
    v = r.data,
    scope = scopeOf(ctx, "team.manage");
  if (
    !canWrite(ctx, "team.manage") ||
    (scope !== "all" && (scope !== "team" || v.operation !== "edit" || ctx.membership.team_id !== v.id))
  )
    return { status: "unavailable" } as const;
  const db = await createClient();
  const result = await db.rpc("workspace_team_lifecycle", {
    p_org: ctx.organization.id,
    p_operation: v.operation,
    ...(v.operation === "create"
      ? { p_name: v.name, p_description: v.description }
      : v.operation === "edit"
        ? { p_team: v.id, p_expected: v.expected, p_name: v.name, p_description: v.description }
        : { p_team: v.id, p_expected: v.expected }),
  });
  const status = teamLifecycleResult.safeParse(result.error ? null : result.data);
  if (!status.success) return { status: "unavailable" } as const;
  if (status.data.status === "saved") {
    revalidatePath("/[locale]/app/team", "page");
    revalidatePath("/[locale]/app/team/bulk-invitations", "page");
  }
  return status.data;
}
