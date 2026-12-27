"use server";
import { revalidatePath } from "next/cache";
import { getWorkspace } from "@/lib/auth/workspace";
import { canWrite, scopeOf } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { branchHoursInput, branchHoursResult } from "./workspace-branch-hours-model";
export async function changeBranchHours(input: unknown) {
  const p = branchHoursInput.safeParse(input);
  if (!p.success) return { status: "invalid" } as const;
  const ctx = await getWorkspace();
  if (!canWrite(ctx, "team.manage") || scopeOf(ctx, "team.manage") !== "all") return { status: "unavailable" } as const;
  const v = p.data,
    db = await createClient();
  const r = await db.rpc("workspace_branch_save_hours", {
    p_org: ctx.organization.id,
    p_branch: v.id,
    p_expected: v.expected,
    ...(v.operation === "override" ? { p_days: v.days, p_start: v.start, p_end: v.end } : {}),
  });
  const parsed = branchHoursResult.safeParse(r.error ? null : r.data);
  if (!parsed.success) return { status: "unavailable" } as const;
  if (parsed.data.status === "saved") revalidatePath("/[locale]/app/branches", "page");
  return parsed.data;
}
