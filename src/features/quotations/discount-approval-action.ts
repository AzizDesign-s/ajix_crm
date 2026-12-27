"use server";
import { getTranslations } from "next-intl/server";
import { resolveWorkspace } from "@/lib/auth/workspace";
import { createClient } from "@/lib/supabase/server";
import { canWrite } from "@/lib/permissions";
export async function saveDiscountApproval(raw: string | null) {
  const t = await getTranslations("quotationDiscountApproval");
  const ctx = await resolveWorkspace();
  const threshold = typeof raw === "string" ? raw.trim() || null : null;
  if (
    !ctx.ok ||
    !canWrite(ctx.ctx, "settings.manage") ||
    (threshold !== null && !/^\d{1,3}(\.\d{1,2})?$/.test(threshold))
  )
    return { ok: false as const, error: t("error") };
  const result = await (
    await createClient()
  ).rpc("workspace_save_discount_approval_threshold", { p_org: ctx.ctx.organization.id, p_threshold: threshold });
  return result.error ? { ok: false as const, error: t("error") } : { ok: true as const, data: undefined };
}
