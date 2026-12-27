"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getWorkspace } from "@/lib/auth/workspace";
import { getAccessSummary } from "@/lib/auth/session";
import { canWrite } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
export async function savePersonalSalesTarget(month: string, currency: string, _previous: string, form: FormData) {
  const ctx = await getWorkspace();
  if (!canWrite(ctx, "team.manage") || !canWrite(ctx, "deals.read") || (await getAccessSummary())?.aal !== "aal2")
    return "failed";
  const data = z
    .object({ member: z.uuid(), target: z.string().regex(/^[0-9]{1,12}(?:\.[0-9]{1,2})?$/) })
    .safeParse(Object.fromEntries(form));
  if (
    !data.success ||
    Number(data.data.target) <= 0 ||
    !z.iso.date().safeParse(month).success ||
    !/^[A-Z]{3}$/.test(currency)
  )
    return "invalid";
  const result = await (
    await createClient()
  ).rpc("set_workspace_personal_sales_target", {
    p_org: ctx.organization.id,
    p_member: data.data.member,
    p_month: month,
    p_currency: currency,
    p_target: data.data.target,
  });
  if (result.error) return "failed";
  if (result.data === "stale") return "stale";
  revalidatePath("/[locale]/app/performance", "page");
  return result.data === "unchanged" ? "unchanged" : "saved";
}
