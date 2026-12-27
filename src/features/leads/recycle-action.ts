"use server";
import { z } from "zod";
import { getTranslations } from "next-intl/server";
import { revalidatePath } from "next/cache";
import { resolveWorkspace } from "@/lib/auth/workspace";
import { canWrite } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
const input = z.strictObject({
  org: z.uuid(),
  lead: z.uuid(),
  expected: z.uuid(),
  target: z.uuid(),
  confirmed: z.literal(true),
});
export async function recycleLead(raw: unknown) {
  const t = await getTranslations("leadRecycle");
  const fail = { ok: false as const, error: t("failed") };
  const parsed = input.safeParse(raw);
  const work = await resolveWorkspace();
  if (
    !parsed.success ||
    !work.ok ||
    work.ctx.organization.id !== parsed.data.org ||
    !canWrite(work.ctx, "leads.update")
  )
    return fail;
  const { data, error } = await (
    await createClient()
  ).rpc("workspace_recycle_lead", {
    p_org: parsed.data.org,
    p_lead: parsed.data.lead,
    p_expected: parsed.data.expected,
    p_target: parsed.data.target,
  });
  if (error || data !== true) return fail;
  for (const path of ["/[locale]/app/leads", "/[locale]/app/leads/board", "/[locale]/app/leads/[id]"])
    revalidatePath(path, "page");
  return { ok: true as const, data: undefined, message: t("saved") };
}
