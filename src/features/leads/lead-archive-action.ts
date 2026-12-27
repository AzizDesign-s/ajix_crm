"use server";
import { getTranslations } from "next-intl/server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { resolveWorkspace } from "@/lib/auth/workspace";
import { canWrite } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { archiveRevision } from "@/features/contacts/contact-archive-model";
const itemsSchema = z
  .array(z.strictObject({ id: z.uuid(), revision: archiveRevision }))
  .min(1)
  .max(500)
  .refine((items) => new Set(items.map((item) => item.id)).size === items.length);
const resultSchema = z.object({
  requested: z.number().int(),
  updated: z.number().int(),
  unchanged: z.number().int(),
  skipped: z.number().int(),
});
export async function bulkArchiveLeads(organizationId: string, items: unknown) {
  const t = await getTranslations("leadArchive");
  const fail = { ok: false, error: t("archiveFailed") } as const;
  const parsed = itemsSchema.safeParse(items);
  const work = await resolveWorkspace();
  if (!parsed.success || !work.ok || work.ctx.organization.id !== organizationId || !canWrite(work.ctx, "leads.update"))
    return fail;
  const { data, error } = await (
    await createClient()
  ).rpc("workspace_bulk_lead_archive", { p_org: organizationId, p_items: parsed.data, p_archive: true });
  const result = resultSchema.safeParse(data);
  if (error || !result.success) return fail;
  revalidatePath("/[locale]/app/leads", "page");
  revalidatePath("/[locale]/app/leads/[id]", "page");
  return { ok: true, data: result.data, message: t("bulkResult", result.data) } as const;
}
