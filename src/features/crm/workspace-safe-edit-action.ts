"use server";
import { revalidatePath } from "next/cache";
import { getWorkspace } from "@/lib/auth/workspace";
import { canWrite } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { editableProjectedFields, projectedEditPatch, safeEditEntities } from "./workspace-safe-edit-model";
import { recordId, type DirectoryEntity } from "./workspace-safe-directory-model";
import { loadWorkspaceDirectory } from "./workspace-safe-directory-data";

export async function updateWorkspaceProjection(
  entity: DirectoryEntity,
  id: string,
  _previous: string,
  form: FormData,
) {
  if (!Object.hasOwn(safeEditEntities, entity) || !recordId.safeParse(id).success) return "failed";
  const ctx = await getWorkspace();
  if (!canWrite(ctx, entity + ".read") || !canWrite(ctx, entity + ".update")) return "failed";
  const read = await loadWorkspaceDirectory(ctx, entity, id, 0, 1);
  const row = read.success ? read.data.rows.find((item) => item.id === id) : undefined;
  if (!row) return "failed";
  const fields = editableProjectedFields(ctx, entity, row);
  const values = Object.fromEntries([...form.entries()].filter(([key]) => !key.startsWith("$ACTION_")));
  const patch = projectedEditPatch(fields, values);
  if (!patch || !fields.length) return "invalid";
  if (!Object.keys(patch).length) return "unchanged";
  const { error } = await (
    await createClient()
  ).rpc("workspace_safe_field_update", {
    p_org: ctx.organization.id,
    p_entity: safeEditEntities[entity],
    p_record: id,
    p_patch: patch,
  });
  if (error) return "failed";
  revalidatePath("/[locale]/app/" + entity, "page");
  revalidatePath("/[locale]/app/" + entity + "/[id]", "page");
  return "saved";
}
