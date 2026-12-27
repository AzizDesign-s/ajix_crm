"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getWorkspace } from "@/lib/auth/workspace";
import { canWrite } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";

export type TagStatus = "" | "saved" | "unchanged" | "limit" | "failed";

export async function updateDirectoryTag(
  entity: "contact" | "company",
  id: string,
  _state: TagStatus,
  form: FormData,
): Promise<TagStatus> {
  if ((entity !== "contact" && entity !== "company") || !z.uuid().safeParse(id).success) return "failed";
  const tag = z.uuid().safeParse(form.get("tag"));
  const op = form.get("operation");
  if (!tag.success || (op !== "add" && op !== "remove")) return "failed";
  const ctx = await getWorkspace();
  const route = entity === "contact" ? "contacts" : "companies";
  if (!canWrite(ctx, route + ".update")) return "failed";
  const db = await createClient();
  const { data, error } = await db.rpc("update_workspace_directory_tag", {
    p_org: ctx.organization.id,
    p_entity: entity,
    p_id: id,
    p_tag: tag.data,
    p_add: op === "add",
  });
  if (error) return error.code === "22023" ? "limit" : "failed";
  if (data !== true && data !== false) return "failed";
  if (data) revalidatePath("/[locale]/app/" + route + "/" + id, "page");
  return data ? "saved" : "unchanged";
}
