"use server";
import { getTranslations } from "next-intl/server";
import { z } from "zod";
import { resolveWorkspace } from "@/lib/auth/workspace";
import { createClient } from "@/lib/supabase/server";
import { canWrite, fieldAccess } from "@/lib/permissions";
export async function setLeadTemperature(input: unknown) {
  const t = await getTranslations("leadTemperature");
  const args = z
    .object({
      lead: z.uuid(),
      revision: z.string().regex(/^\d{1,18}$/),
      temperature: z.enum(["cold", "warm", "hot"]).nullable(),
    })
    .safeParse(input);
  const ctx = await resolveWorkspace();
  if (
    !args.success ||
    !ctx.ok ||
    !canWrite(ctx.ctx, "leads.update") ||
    fieldAccess(ctx.ctx, "lead", "temperature") !== "edit"
  )
    return { ok: false as const, error: t("unavailable") };
  const { lead, revision, temperature } = args.data;
  const result = await (
    await createClient()
  ).rpc("workspace_set_lead_temperature", {
    p_org: ctx.ctx.organization.id,
    p_lead: lead,
    p_expected: revision,
    p_temperature: temperature,
  });
  if (result.error || result.data === "stale")
    return { ok: false as const, error: t(result.data === "stale" ? "stale" : "unavailable") };
  return { ok: true as const, data: undefined, message: t(result.data === "unchanged" ? "unchanged" : "saved") };
}
