"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { integrations } from "@/config/server-env";
import { ActionError, parseInput, runAction, unwrap } from "@/lib/actions";
import { getWorkspace } from "@/lib/auth/workspace";
import { sanitizeFileName, sniffMatches, validateUpload } from "@/lib/files";
import { canWrite } from "@/lib/permissions";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { activitySchema, noteSchema } from "@/lib/validation/schemas";

const ENTITY_COLUMN = {
  lead: "lead_id",
  contact: "contact_id",
  company: "company_id",
  deal: "deal_id",
  quotation: "quotation_id",
  product: "product_id",
} as const;
const ENTITY_PATH = {
  lead: "leads",
  contact: "contacts",
  company: "companies",
  deal: "deals",
  quotation: "quotations",
  product: "products",
} as const;
type Entity = keyof typeof ENTITY_COLUMN;
const entitySchema = z.enum(["lead", "contact", "company", "deal", "quotation", "product"]);

function assertWritable(ctx: Awaited<ReturnType<typeof getWorkspace>>) {
  if (ctx.accessLevel !== "write") throw new ActionError("This workspace is read-only.", "read_only");
}

export async function addNote(input: unknown) {
  return runAction(async () => {
    const ctx = await getWorkspace();
    assertWritable(ctx);
    const data = parseInput(noteSchema, input);
    const supabase = await createClient();
    unwrap(
      await supabase.from("notes").insert({
        organization_id: ctx.organization.id,
        body: data.body,
        owner_id: ctx.userId,
        [ENTITY_COLUMN[data.entity]]: data.entity_id,
      }),
      "addNote",
    );
    revalidatePath(`/[locale]/app/${ENTITY_PATH[data.entity]}/${data.entity_id}`, "page");
    return undefined;
  });
}

export async function deleteNote(noteId: string) {
  return runAction(async () => {
    const supabase = await createClient();
    const { data } = await supabase
      .from("notes")
      .update({ deleted_at: new Date().toISOString() })
      .eq("id", z.string().uuid().parse(noteId))
      .select("id");
    if (!data?.length) throw new ActionError("You can only delete your own notes.", "forbidden");
    return undefined;
  });
}

export async function saveActivity(input: unknown, activityId?: string) {
  return runAction(async () => {
    const ctx = await getWorkspace();
    assertWritable(ctx);
    const data = parseInput(activitySchema, input);
    const supabase = await createClient();
    const row = {
      ...data,
      owner_id: data.owner_id ?? ctx.userId,
      completed_at: data.status === "completed" ? new Date().toISOString() : null,
      completed_by: data.status === "completed" ? ctx.userId : null,
    };
    if (activityId) {
      unwrap(
        await supabase
          .from("activities")
          .update(row)
          .eq("id", z.string().uuid().parse(activityId))
          .select("id")
          .single(),
        "updateActivity",
      );
      return { id: activityId };
    }
    if (!canWrite(ctx, "activities.create")) throw new ActionError("You cannot create activities.", "forbidden");
    const created = unwrap(
      await supabase
        .from("activities")
        .insert({ ...row, organization_id: ctx.organization.id })
        .select("id")
        .single(),
      "createActivity",
    );
    if (data.recurrence && (data.due_at || data.start_at))
      await createRecurrences(ctx.organization.id, created.id, row);
    return { id: created.id as string };
  }, "Activity saved");
}

async function createRecurrences(orgId: string, parentId: string, row: Record<string, unknown>) {
  const supabase = await createClient();
  const base = new Date(String(row.due_at ?? row.start_at));
  const until = row.recurrence_until
    ? new Date(`${row.recurrence_until}T23:59:59Z`)
    : new Date(base.getTime() + 90 * 86400000);
  const step = row.recurrence === "daily" ? 1 : row.recurrence === "weekly" ? 7 : 0;
  const occurrences: Record<string, unknown>[] = [];
  for (let i = 1; i <= 52; i++) {
    const d = new Date(base);
    if (step) d.setUTCDate(d.getUTCDate() + step * i);
    else d.setUTCMonth(d.getUTCMonth() + i);
    if (d > until) break;
    const shift = d.getTime() - base.getTime();
    occurrences.push({
      ...row,
      organization_id: orgId,
      recurrence_parent_id: parentId,
      due_at: row.due_at ? new Date(Date.parse(String(row.due_at)) + shift).toISOString() : null,
      start_at: row.start_at ? new Date(Date.parse(String(row.start_at)) + shift).toISOString() : null,
      end_at: row.end_at ? new Date(Date.parse(String(row.end_at)) + shift).toISOString() : null,
      status: "open",
      completed_at: null,
      completed_by: null,
    });
  }
  if (occurrences.length) unwrap(await supabase.from("activities").insert(occurrences), "recurrences");
}

export async function setActivityStatus(activityId: string, status: "open" | "completed" | "cancelled") {
  return runAction(async () => {
    const ctx = await getWorkspace();
    assertWritable(ctx);
    const supabase = await createClient();
    const { data } = await supabase
      .from("activities")
      .update({
        status,
        completed_at: status === "completed" ? new Date().toISOString() : null,
        completed_by: status === "completed" ? ctx.userId : null,
      })
      .eq("id", z.string().uuid().parse(activityId))
      .select("id");
    if (!data?.length) throw new ActionError("You cannot update this activity.", "forbidden");
    return undefined;
  });
}

export async function deleteActivity(activityId: string) {
  return runAction(async () => {
    const supabase = await createClient();
    const { data } = await supabase
      .from("activities")
      .update({ deleted_at: new Date().toISOString() })
      .eq("id", z.string().uuid().parse(activityId))
      .select("id");
    if (!data?.length) throw new ActionError("You cannot delete this activity.", "forbidden");
    return undefined;
  });
}

/* --------------------------------- Files ---------------------------------- */

const uploadRequestSchema = z.object({
  entity: entitySchema,
  entityId: z.string().uuid(),
  fileName: z.string().min(1).max(255),
  mimeType: z.string().max(120),
  size: z.number().int().positive(),
});

/** Step 1: validate and return a signed upload URL (browser uploads directly to private storage). */
export async function createUploadUrl(input: unknown) {
  return runAction(async () => {
    const ctx = await getWorkspace();
    assertWritable(ctx);
    const data = parseInput(uploadRequestSchema, input);
    const problem = validateUpload(data.fileName, data.mimeType, data.size);
    if (problem) throw new ActionError(problem, "invalid_file");
    const limit = ctx.subscription?.storage_limit_mb;
    if (limit && ctx.organization.storage_used_bytes + data.size > limit * 1024 * 1024) {
      throw new ActionError("Storage quota exceeded for this organization.", "quota");
    }
    const supabase = await createClient();
    const table = ENTITY_PATH[data.entity as Entity] === "products" ? "products" : ENTITY_PATH[data.entity as Entity];
    const { data: parent } = await supabase.from(table).select("id").eq("id", data.entityId).maybeSingle();
    if (!parent) throw new ActionError("Record not found.", "not_found");

    const path = `${ctx.organization.id}/${data.entity}/${data.entityId}/${randomUUID()}-${sanitizeFileName(data.fileName)}`;
    const { data: signed, error } = await supabase.storage.from("crm-files").createSignedUploadUrl(path);
    if (error || !signed)
      throw new ActionError("Could not prepare the upload. Check storage configuration.", "storage");
    return { path, token: signed.token, signedUrl: signed.signedUrl };
  });
}

/** Step 2: verify the uploaded object (size + magic bytes) and register the attachment. */
export async function registerAttachment(input: unknown) {
  return runAction(async () => {
    const ctx = await getWorkspace();
    const data = parseInput(uploadRequestSchema.extend({ path: z.string().max(600) }), input);
    if (!data.path.startsWith(`${ctx.organization.id}/${data.entity}/${data.entityId}/`))
      throw new ActionError("Invalid upload path.", "forbidden");
    const supabase = await createClient();

    if (integrations.serviceRole) {
      const admin = createAdminClient();
      const { data: blob, error } = await admin.storage.from("crm-files").download(data.path);
      if (error || !blob) throw new ActionError("Upload not found.", "not_found");
      const head = new Uint8Array(await blob.slice(0, 1024).arrayBuffer());
      if (blob.size !== data.size || !sniffMatches(data.mimeType, head)) {
        await admin.storage.from("crm-files").remove([data.path]);
        throw new ActionError("The uploaded file failed validation and was removed.", "invalid_file");
      }
    }

    unwrap(
      await supabase.from("attachments").insert({
        organization_id: ctx.organization.id,
        storage_path: data.path,
        file_name: data.fileName.slice(0, 255),
        mime_type: data.mimeType,
        size_bytes: data.size,
        owner_id: ctx.userId,
        [ENTITY_COLUMN[data.entity as Entity]]: data.entityId,
      }),
      "registerAttachment",
    );
    return undefined;
  }, "File uploaded");
}

export async function getAttachmentUrl(attachmentId: string) {
  return runAction(async () => {
    const supabase = await createClient();
    const { data: row } = await supabase
      .from("attachments")
      .select("storage_path, file_name")
      .eq("id", z.string().uuid().parse(attachmentId))
      .is("deleted_at", null)
      .maybeSingle();
    if (!row) throw new ActionError("File not found.", "not_found");
    const { data, error } = await supabase.storage
      .from("crm-files")
      .createSignedUrl(row.storage_path, 60, { download: row.file_name });
    if (error || !data) throw new ActionError("Could not create a download link.", "storage");
    return data.signedUrl;
  });
}

export async function deleteAttachment(attachmentId: string) {
  return runAction(async () => {
    const supabase = await createClient();
    const { data } = await supabase
      .from("attachments")
      .update({ deleted_at: new Date().toISOString() })
      .eq("id", z.string().uuid().parse(attachmentId))
      .select("storage_path");
    if (!data?.length) throw new ActionError("You cannot delete this file.", "forbidden");
    await supabase.storage.from("crm-files").remove([data[0]!.storage_path]);
    return undefined;
  });
}

export async function setRecordTags(
  entity: "lead" | "contact" | "company" | "deal",
  entityId: string,
  tagIds: string[],
) {
  return runAction(async () => {
    const ctx = await getWorkspace();
    assertWritable(ctx);
    const supabase = await createClient();
    const id = z.string().uuid().parse(entityId);
    const ids = z.array(z.string().uuid()).max(30).parse(tagIds);
    unwrap(await supabase.from("record_tags").delete().eq("entity_type", entity).eq("entity_id", id));
    if (ids.length)
      unwrap(
        await supabase
          .from("record_tags")
          .insert(
            ids.map((tag_id) => ({ organization_id: ctx.organization.id, tag_id, entity_type: entity, entity_id: id })),
          ),
      );
    return undefined;
  });
}
