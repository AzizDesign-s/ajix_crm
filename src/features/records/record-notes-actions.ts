"use server";
import { z } from "zod";
import { getTranslations } from "next-intl/server";
import { revalidatePath } from "next/cache";
import { getWorkspace } from "@/lib/auth/workspace";
import { canWrite } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import type { ActionResult } from "@/lib/errors";
import { recordNoteModule, recordNoteMutation } from "./record-notes-model";

// Deliberately no generic queue drain: editing internal notes does not send messages.
export async function mutateRecordNote(input: unknown): Promise<ActionResult<{ id: string }>> {
  const t = await getTranslations("recordNotes");
  const data = recordNoteMutation.safeParse(input);
  if (!data.success) return { ok: false, error: t("invalid"), code: "validation" };
  const d = data.data;
  try {
    const ctx = await getWorkspace();
    const moduleKey = recordNoteModule[d.entity];
    if (ctx.organization.id !== d.workspaceId || !canWrite(ctx, `${moduleKey}.update`))
      return { ok: false, error: t("unavailable"), code: "forbidden" };
    const supabase = await createClient();
    const result = await supabase.rpc("workspace_record_notes", {
      p_org: ctx.organization.id,
      p_entity: d.entity,
      p_record: d.entityId,
      p_operation: d.operation,
      p_note: d.noteId,
      p_body: "body" in d ? d.body : null,
      p_expected: "expected" in d ? d.expected : null,
      p_pinned: "pinned" in d ? d.pinned : null,
    });
    if (result.error?.code === "40001") return { ok: false, error: t("stale"), code: "conflict" };
    const proof = z.strictObject({ id: z.uuid() }).safeParse(result.data);
    if (result.error || !proof.success || proof.data.id !== d.noteId)
      return { ok: false, error: t("unavailable"), code: "forbidden" };
    revalidatePath(`/[locale]/app/${moduleKey}/${d.entityId}`, "page");
    return { ok: true, data: proof.data, message: t("saved") };
  } catch {
    return { ok: false, error: t("unavailable"), code: "unknown" };
  }
}
