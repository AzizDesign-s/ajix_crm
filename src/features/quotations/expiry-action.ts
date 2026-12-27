"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getTranslations } from "next-intl/server";
import { resolveWorkspace } from "@/lib/auth/workspace";
import { createClient } from "@/lib/supabase/server";
import { canWrite } from "@/lib/permissions";
import { quotationPricingVisible } from "./pdf-model";

export async function expireQuotationVersionAction(quote: string, version: string) {
  const t = await getTranslations("quotationExpiry");
  const workspace = await resolveWorkspace();
  const input = z.object({ quote: z.string().uuid(), version: z.string().uuid() }).safeParse({ quote, version });
  if (
    !workspace.ok ||
    !input.success ||
    !canWrite(workspace.ctx, "quotations.update") ||
    !quotationPricingVisible(workspace.ctx)
  )
    return { ok: false as const, error: t("failed") };
  const reply = await (
    await createClient()
  ).rpc("workspace_expire_quotation_version", {
    p_org: workspace.ctx.organization.id,
    p_quote: input.data.quote,
    p_version: input.data.version,
  });
  if (reply.error) return { ok: false as const, error: t("failed") };
  revalidatePath(`/[locale]/app/quotations/${input.data.quote}`, "page");
  return { ok: true as const, data: undefined };
}
