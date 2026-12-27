"use server";
import { getTranslations } from "next-intl/server";
import { z } from "zod";
import type { ActionResult } from "@/lib/errors";
import { getWorkspace } from "@/lib/auth/workspace";
import { can, canWrite } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { needsSafeDirectory, type DirectoryEntity } from "./workspace-safe-directory-model";
import { safeEditEntities } from "./workspace-safe-edit-model";
import { parseSafeCreate } from "./workspace-safe-create-model";
export async function createWorkspaceProjection(
  entity: DirectoryEntity,
  value: unknown,
): Promise<ActionResult<{ id: string }>> {
  const t = await getTranslations("workspaceSafeCreate");
  if (!Object.hasOwn(safeEditEntities, entity) || !value || typeof value !== "object" || Array.isArray(value))
    return { ok: false, code: "validation", error: t("failure") };
  const ctx = await getWorkspace();
  if (!needsSafeDirectory(ctx) || !canWrite(ctx, entity + ".create") || !can(ctx, entity + ".read"))
    return { ok: false, code: "forbidden", error: t("failure") };
  const patch = parseSafeCreate(ctx, entity, value as Record<string, unknown>);
  if (!patch) return { ok: false, code: "validation", error: t("failure") };
  const db = await createClient();
  const result = await db.rpc("workspace_safe_field_insert", {
    p_org: ctx.organization.id,
    p_entity: safeEditEntities[entity],
    p_input: patch,
  });
  const id = z.uuid().safeParse(result.data);
  if (result.error || !id.success) return { ok: false, code: "rule", error: t("failure") };
  return { ok: true, data: { id: id.data }, message: t("saved") };
}
