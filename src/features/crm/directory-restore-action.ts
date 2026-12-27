"use server";

import { getTranslations } from "next-intl/server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { resolveWorkspace } from "@/lib/auth/workspace";
import { canWrite } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";

export async function restoreDirectoryRecord(organizationId: string, entity: "contacts" | "companies", id: string) {
  const t = await getTranslations("directoryRestore");
  const fail = { ok: false, error: t("failed") } as const;
  if ((entity !== "contacts" && entity !== "companies") || !z.uuid().safeParse(id).success) return fail;
  const workspace = await resolveWorkspace();
  if (!workspace.ok || workspace.ctx.organization.id !== organizationId || !canWrite(workspace.ctx, entity + ".update"))
    return fail;
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("workspace_restore_directory_record", {
    p_org: organizationId,
    p_entity: entity,
    p_id: id,
  });
  if (error || data !== true) return fail;
  revalidatePath("/[locale]/app/" + entity, "page");
  revalidatePath("/[locale]/app/" + entity + "/[id]", "page");
  return { ok: true, data: undefined, message: t("restored") } as const;
}
