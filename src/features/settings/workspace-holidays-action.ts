"use server";
import { revalidatePath } from "next/cache";
import { getWorkspace } from "@/lib/auth/workspace";
import { canWrite } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { holidayInput, holidayResult } from "./workspace-holidays-model";
export async function changeWorkspaceHoliday(input: unknown) {
  const parsed = holidayInput.safeParse(input);
  if (!parsed.success) return { status: "invalid" } as const;
  const ctx = await getWorkspace();
  if (!canWrite(ctx, "settings.manage")) return { status: "unavailable" } as const;
  const v = parsed.data;
  const db = await createClient();
  const r = await db.rpc("workspace_change_holiday", {
    p_org: ctx.organization.id,
    p_operation: v.operation,
    ...(v.operation === "add" ? { p_date: v.date, p_name: v.name } : { p_id: v.id, p_expected: v.expected }),
  });
  const result = holidayResult.safeParse(r.error ? null : r.data);
  if (!result.success) return { status: "unavailable" } as const;
  if (result.data.status === "saved") revalidatePath("/[locale]/app/settings/[[...section]]", "page");
  return result.data;
}
