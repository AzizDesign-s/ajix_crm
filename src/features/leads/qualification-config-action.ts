"use server";

import { getTranslations } from "next-intl/server";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { resolveWorkspace } from "@/lib/auth/workspace";
import { canWrite } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";

export async function saveLeadReason(
  scope: string,
  id: string | null,
  active: boolean,
  labelEn?: string,
  labelAr?: string,
) {
  const t = await getTranslations("qualification");
  const fail = { ok: false, error: t("settingsFailed") } as const;
  const workspace = await resolveWorkspace();
  if (!workspace.ok || workspace.ctx.organization.id !== scope || !canWrite(workspace.ctx, "settings.manage"))
    return fail;
  const schema = z
    .string()
    .trim()
    .min(1)
    .max(100)
    .regex(/^[^\u0000-\u001f\u007f]+$/);
  const labels = z.tuple([schema, schema]).safeParse([labelEn, labelAr]);
  if (id ? !z.uuid().safeParse(id).success : !labels.success) return fail;
  const client = await createClient();
  const { data, error } = await client.rpc("workspace_manage_lead_reason", {
    p_org: scope,
    p_reason: id,
    p_active: active,
    p_label_en: id ? null : labels.data?.[0],
    p_label_ar: id ? null : labels.data?.[1],
  });
  if (error || data !== true) return fail;
  revalidatePath("/[locale]/app/settings/[[...section]]", "page");
  return { ok: true, data: undefined, message: t("settingsSaved") } as const;
}
