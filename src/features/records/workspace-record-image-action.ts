"use server";
import { resolveWorkspace } from "@/lib/auth/workspace";
import { can, canWrite, fieldAccess } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { revalidatePath } from "next/cache";
import { recordImageKind, recordImageMutation, type ImageKind } from "./workspace-record-image-model";
export type RecordImageStatus = "" | "saved" | "unchanged" | "invalid" | "conflict" | "unavailable";
export async function saveWorkspaceRecordImage(
  org: string,
  kind: ImageKind,
  id: string,
  revision: number,
  _last: RecordImageStatus,
  form: FormData,
): Promise<RecordImageStatus> {
  const value = form.get("attachment");
  const parsed = recordImageMutation.safeParse({ org, kind, id, revision, attachment: value === "" ? null : value });
  if (!parsed.success) return "invalid";
  const d = parsed.data,
    shape = recordImageKind[d.kind],
    workspace = await resolveWorkspace();
  if (
    !workspace.ok ||
    workspace.ctx.organization.id !== d.org ||
    !can(workspace.ctx, shape.module + ".read") ||
    !canWrite(workspace.ctx, shape.module + ".update") ||
    fieldAccess(workspace.ctx, d.kind, shape.field) !== "edit"
  )
    return "unavailable";
  const db = await createClient();
  const { data, error } = await db.rpc("save_workspace_record_image", {
    p_org: d.org,
    p_kind: d.kind,
    p_record: d.id,
    p_expected: d.revision,
    p_attachment: d.attachment,
  });
  if (error) return "unavailable";
  if (data === "saved") revalidatePath("/[locale]/app/" + shape.module + "/" + d.id, "page");
  return data === "saved" || data === "unchanged" || data === "invalid" || data === "conflict" ? data : "unavailable";
}
