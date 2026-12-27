"use server";

import { getTranslations } from "next-intl/server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { resolveWorkspace } from "@/lib/auth/workspace";
import { canWrite } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { restorableTables, type RestorableTable } from "./deleted-records-model";

export async function restoreDeletedRecord(organizationId: string, table: RestorableTable, id: string) {
  const t = await getTranslations("directoryRestore");
  const fail = { ok: false, error: t("failed") } as const;
  const parsed = z.enum(restorableTables).safeParse(table);
  if (!parsed.success || !z.uuid().safeParse(id).success) return fail;
  const workspace = await resolveWorkspace();
  if (
    !workspace.ok ||
    workspace.ctx.organization.id !== organizationId ||
    !canWrite(workspace.ctx, `${parsed.data}.update`)
  )
    return fail;
  const { data, error } = await (
    await createClient()
  ).rpc("workspace_restore_record", {
    p_org: organizationId,
    p_entity: parsed.data,
    p_id: id,
  });
  if (error || data !== true) return fail;
  revalidatePath("/[locale]/app/" + parsed.data, "page");
  revalidatePath("/[locale]/app/" + parsed.data + "/[id]", "page");
  return { ok: true, data: undefined, message: t("restored") } as const;
}
