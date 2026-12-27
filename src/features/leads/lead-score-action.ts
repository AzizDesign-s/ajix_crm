"use server";
import { getTranslations } from "next-intl/server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { resolveWorkspace } from "@/lib/auth/workspace";
import { canWrite, fieldAccess } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { scoreRules, scoreSnapshot } from "./lead-score-model";
export async function saveLeadScoreRules(org: string, raw: unknown) {
  const t = await getTranslations("leadScore"),
    parsed = scoreRules.safeParse(raw),
    work = await resolveWorkspace();
  if (!parsed.success || !work.ok || work.ctx.organization.id !== org || !canWrite(work.ctx, "settings.manage"))
    return { ok: false, error: t("unavailable") } as const;
  const r = parsed.data;
  const { data, error } = await (
    await createClient()
  ).rpc("workspace_set_lead_score_rules", {
    p_org: org,
    p_expected: r.revision,
    p_qualified: r.qualified,
    p_priority: r.priority,
    p_follow_up: r.follow_up,
  });
  if (error || data === "conflict")
    return { ok: false, error: t(data === "conflict" ? "conflict" : "unavailable") } as const;
  if (data !== "saved" && data !== "unchanged") return { ok: false, error: t("unavailable") } as const;
  revalidatePath("/[locale]/app/settings/[[...section]]", "page");
  revalidatePath("/[locale]/app/leads/[id]", "page");
  return { ok: true, data: undefined, message: t(data === "unchanged" ? "unchanged" : "rulesSaved") } as const;
}
export async function applyLeadScore(org: string, id: string, raw: unknown) {
  const t = await getTranslations("leadScore"),
    parsed = scoreSnapshot.safeParse(raw),
    work = await resolveWorkspace();
  if (
    !z.uuid().safeParse(id).success ||
    !parsed.success ||
    !work.ok ||
    work.ctx.organization.id !== org ||
    !canWrite(work.ctx, "leads.update") ||
    fieldAccess(work.ctx, "lead", "score") !== "edit"
  )
    return { ok: false, error: t("unavailable") } as const;
  const { data, error } = await (
    await createClient()
  ).rpc("workspace_apply_lead_score", { p_org: org, p_lead: id, p_expected: parsed.data });
  if (error || data === "conflict")
    return { ok: false, error: t(data === "conflict" ? "conflict" : "unavailable") } as const;
  if (data !== "saved" && data !== "unchanged") return { ok: false, error: t("unavailable") } as const;
  revalidatePath("/[locale]/app/leads/[id]", "page");
  revalidatePath("/[locale]/app/leads", "page");
  return { ok: true, data: undefined, message: t(data === "unchanged" ? "unchanged" : "applied") } as const;
}
