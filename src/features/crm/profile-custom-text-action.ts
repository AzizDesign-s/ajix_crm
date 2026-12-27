"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getWorkspace } from "@/lib/auth/workspace";
import { canWrite, hasModule } from "@/lib/permissions";
import { profileCustomRevision, profileCustomScalarKind, type ProfileCustomScalarKind } from "./profile-custom-scalar";
import { createClient } from "@/lib/supabase/server";

export type CustomTextStatus = "" | "saved" | "unchanged" | "required" | "invalid" | "conflict" | "failed";
export async function saveProfileCustomText(
  entity: "contact" | "company",
  id: string,
  key: string,
  kind: ProfileCustomScalarKind,
  revision: string,
  previous: string | null,
  _old: CustomTextStatus,
  form: FormData,
): Promise<CustomTextStatus> {
  const value = form.get("value");
  if (
    (entity !== "contact" && entity !== "company") ||
    !z.uuid().safeParse(id).success ||
    !z
      .string()
      .regex(/^[a-z][a-z0-9_]{0,40}$/)
      .safeParse(key).success ||
    !profileCustomScalarKind.safeParse(kind).success ||
    !profileCustomRevision.safeParse(revision).success ||
    !(previous === null || (typeof previous === "string" && previous.length <= 2000)) ||
    typeof value !== "string" ||
    value.length > 2000
  )
    return "invalid";
  const ctx = await getWorkspace();
  const area = entity === "contact" ? "contacts" : "companies";
  if (!canWrite(ctx, area + ".update") || !hasModule(ctx, "customization")) return "failed";
  const db = await createClient();
  const { data, error } = await db.rpc("update_workspace_profile_custom_scalar", {
    p_org: ctx.organization.id,
    p_entity: entity,
    p_id: id,
    p_key: key,
    p_kind: kind,
    p_revision: revision,
    p_previous: previous,
    p_value: value,
  });
  if (error?.code === "40001") return "conflict";
  if (error) return "failed";
  if (data === "saved") revalidatePath("/[locale]/app/" + area + "/" + id, "page");
  return data === "saved" || data === "unchanged" || data === "required" || data === "invalid" || data === "conflict"
    ? data
    : "failed";
}
