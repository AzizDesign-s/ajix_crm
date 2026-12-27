"use server";

import { z } from "zod";
import { getTranslations } from "next-intl/server";
import { revalidatePath } from "next/cache";
import { resolveWorkspace } from "@/lib/auth/workspace";
import { canWrite } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";

const preview = z.discriminatedUnion("blocked", [
  z.object({
    blocked: z.null(),
    fields: z
      .array(z.enum(["email", "phone", "whatsapp", "company_name", "job_title", "website", "estimated_value"]))
      .max(7),
    revision: z.tuple([z.string(), z.string(), z.array(z.string()).max(7)]),
  }),
  z.object({ blocked: z.enum(["contact", "fields", "access", "converted", "not_current", "linked"]) }),
]);

export async function readDuplicateMergePlan(candidate: string) {
  const t = await getTranslations("duplicates");
  const fail = { ok: false, error: t("planUnavailable") } as const;
  if (!z.uuid().safeParse(candidate).success) return fail;
  const workspace = await resolveWorkspace();
  if (!workspace.ok || !canWrite(workspace.ctx, "leads.update")) return fail;
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("workspace_lead_merge_preview", {
    p_org: workspace.ctx.organization.id,
    p_candidate: candidate,
  });
  const parsed = preview.safeParse(data);
  return !error && parsed.success ? ({ ok: true, data: parsed.data } as const) : fail;
}

export async function confirmDuplicateMerge(candidate: string, revision: unknown) {
  const t = await getTranslations("duplicates");
  const fail = { ok: false, error: t("mergeUnavailable") } as const;
  const parsed = z
    .tuple([z.string().max(40), z.string().max(40), z.array(z.string().max(40)).max(7)])
    .safeParse(revision);
  if (!z.uuid().safeParse(candidate).success || !parsed.success) return fail;
  const workspace = await resolveWorkspace();
  if (!workspace.ok || !canWrite(workspace.ctx, "leads.update")) return fail;
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("workspace_merge_duplicate_lead", {
    p_org: workspace.ctx.organization.id,
    p_candidate: candidate,
    p_revision: parsed.data,
  });
  if (error || data !== true) return fail;
  revalidatePath("/[locale]/app/leads", "page");
  revalidatePath("/[locale]/app/leads/duplicates", "page");
  return { ok: true, data: undefined, message: t("mergeComplete") } as const;
}
