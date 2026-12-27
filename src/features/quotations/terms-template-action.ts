"use server";
import { z } from "zod";
import { getTranslations } from "next-intl/server";
import { resolveWorkspace } from "@/lib/auth/workspace";
import { canWrite } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
export async function writeTermsTemplate(input: unknown) {
  const t = await getTranslations("quotationTermsTemplates");
  const workspace = await resolveWorkspace();
  const parsed = z
    .discriminatedUnion("action", [
      z.object({
        action: z.literal("save"),
        id: z.uuid().nullable(),
        name: z.string().trim().min(1).max(80),
        nameAr: z.string().trim().min(1).max(80),
        terms: z.string().max(5000),
        validity: z.number().int().min(1).max(365),
      }),
      z.object({ action: z.literal("delete"), id: z.uuid() }),
    ])
    .safeParse(input);
  if (
    !workspace.ok ||
    !parsed.success ||
    !canWrite(workspace.ctx, "settings.manage") ||
    !canWrite(workspace.ctx, "quotations.manage")
  )
    return { ok: false as const, error: t("error") };
  const data = parsed.data;
  const result = await (
    await createClient()
  ).rpc("workspace_write_quote_terms_template", {
    p_org: workspace.ctx.organization.id,
    p_id: data.id,
    p_action: data.action,
    p_name: data.action === "save" ? data.name : null,
    p_name_ar: data.action === "save" ? data.nameAr : null,
    p_terms: data.action === "save" ? data.terms : null,
    p_validity: data.action === "save" ? data.validity : null,
  });
  return result.error ? { ok: false as const, error: t("error") } : { ok: true as const, data: undefined };
}
