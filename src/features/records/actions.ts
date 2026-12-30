"use server";

import { randomUUID } from "node:crypto";
import { getTranslations } from "next-intl/server";
import { z } from "zod";
import { ACTIVITY_STATUSES, LEAD_PRIORITIES } from "@/config/site";
import { integrations } from "@/config/server-env";
import { ActionError, parseInput, runAction, unwrap } from "@/lib/actions";
import { getWorkspace } from "@/lib/auth/workspace";
import { sanitizeFileName, sniffMatches, validateUpload } from "@/lib/files";
import { logger } from "@/lib/logger";
import { canWrite, stripReadOnlyFields } from "@/lib/permissions";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { activitySchema, datetime, requiredText, text } from "@/lib/validation/schemas";

const ENTITY_COLUMN = {
  lead: "lead_id",
  contact: "contact_id",
  company: "company_id",
  deal: "deal_id",
  quotation: "quotation_id",
  product: "product_id",
  activity: "activity_id",
} as const;
type Entity = keyof typeof ENTITY_COLUMN;
const entitySchema = z.enum(["lead", "contact", "company", "deal", "quotation", "product", "activity"]);

function assertWritable(ctx: Awaited<ReturnType<typeof getWorkspace>>) {
  if (ctx.accessLevel !== "write") throw new ActionError("This workspace is read-only.", "read_only");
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
          .eq("organization_id", ctx.organization.id)
          .select("id")
          .single(),
        "updateActivity",
      );
      return { id: activityId };
    }
    if (!canWrite(ctx, "activities.create")) throw new ActionError("You cannot create activities.", "forbidden");
    if (data.recurrence) {
      const response = await supabase.rpc("create_workspace_activity_series", {
        p_org: ctx.organization.id,
        p_activity: data,
      });
      if (response.error?.code === "22023") {
        const t = await getTranslations("activities");
        throw new ActionError(t("invalidSeries"), "validation_failed");
      }
      return { id: unwrap(response, "createActivitySeries") as string };
    }
    const created = unwrap(
      await supabase
        .from("activities")
        .insert({ ...row, organization_id: ctx.organization.id })
        .select("id")
        .single(),
      "createActivity",
    );
    return { id: created.id as string };
  }, "Activity saved");
}

const activityEditSchema = z.object({
  subject: requiredText(300).optional(),
  description: text(5000),
  priority: z.enum(LEAD_PRIORITIES).optional(),
  due_at: datetime,
});

/** Changes only the details that were sent, so nothing hidden from this person is cleared. */
export async function editActivity(activityId: string, input: Record<string, unknown>, expectedUpdatedAt?: string) {
  return runAction(async () => {
    const ctx = await getWorkspace();
    assertWritable(ctx);
    const data = parseInput(activityEditSchema, input);
    const row = stripReadOnlyFields(ctx, "activity", {
      ...(data.subject ? { subject: data.subject } : {}),
      ...(data.priority ? { priority: data.priority } : {}),
      ...("description" in input ? { description: data.description ?? null } : {}),
      ...("due_at" in input ? { due_at: data.due_at ?? null } : {}),
    });
    if (!Object.keys(row).length) throw new ActionError("You cannot update this activity.", "forbidden");
    const supabase = await createClient();
    // The change time is not readable directly, so it comes from the same guarded function as the page.
    if (expectedUpdatedAt) {
      const { data: now } = (await supabase.rpc("workspace_activity_detail", {
        p_org: ctx.organization.id,
        p_activity: z.string().uuid().parse(activityId),
      })) as { data: { record?: { updated_at?: string } } | null };
      if (now?.record?.updated_at !== expectedUpdatedAt)
        throw new ActionError((await getTranslations("activityActions"))("changedMeanwhile"), "conflict");
    }
    const query = supabase
      .from("activities")
      .update(row)
      .eq("id", z.string().uuid().parse(activityId))
      .eq("organization_id", ctx.organization.id)
      .is("deleted_at", null);
    const changed = unwrap(await query.select("id"), "editActivity") as { id: string }[];
    if (!changed.length) throw new ActionError("You cannot update this activity.", "forbidden");
    return undefined;
  }, "Activity saved");
}

export async function setActivityStatus(activityId: string, input: "open" | "in_progress" | "completed" | "cancelled") {
  return runAction(async () => {
    const status = parseInput(z.enum(ACTIVITY_STATUSES), input);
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
      .eq("organization_id", ctx.organization.id)
      .select("id");
    if (!data?.length) throw new ActionError("You cannot update this activity.", "forbidden");
    return undefined;
  });
}

const bulkActivitySchema = z
  .object({
    ids: z.array(z.uuid()).min(1).max(100),
    owner_id: z.uuid().optional(),
    due_at: z.iso.datetime({ offset: true }).optional(),
    done: z.literal(true).optional(),
  })
  .refine((value) => [value.owner_id, value.due_at, value.done].filter(Boolean).length === 1);

/** One change for several activities. Rows this person may not change are left alone and counted. */
export async function bulkActivityAction(input: unknown) {
  return runAction(async () => {
    const ctx = await getWorkspace();
    assertWritable(ctx);
    const data = parseInput(bulkActivitySchema, input);
    if (!canWrite(ctx, "activities.update")) throw new ActionError("You cannot update this activity.", "forbidden");
    const row = data.done
      ? { status: "completed", completed_at: new Date().toISOString(), completed_by: ctx.userId }
      : stripReadOnlyFields(ctx, "activity", data.owner_id ? { owner_id: data.owner_id } : { due_at: data.due_at });
    if (!Object.keys(row).length) throw new ActionError("You cannot update this activity.", "forbidden");
    const ids = [...new Set(data.ids)];
    const supabase = await createClient();
    const changed = unwrap(
      await supabase
        .from("activities")
        .update(row)
        .in("id", ids)
        .eq("organization_id", ctx.organization.id)
        .is("deleted_at", null)
        .in("status", ["open", "in_progress"])
        .select("id"),
      "bulkActivities",
    ) as { id: string }[];
    if (!changed.length) throw new ActionError("You cannot update this activity.", "forbidden");
    return { updated: changed.length, requested: ids.length };
  }, "Activity saved");
}

export async function deleteActivity(activityId: string) {
  return runAction(async () => {
    const ctx = await getWorkspace();
    assertWritable(ctx);
    const supabase = await createClient();
    const { data } = await supabase
      .from("activities")
      .update({ deleted_at: new Date().toISOString() })
      .eq("id", z.string().uuid().parse(activityId))
      .eq("organization_id", ctx.organization.id)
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
    const { data: permitted, error: permissionError } = await supabase.rpc("workspace_can_attach", {
      p_org: ctx.organization.id,
      p_entity: data.entity,
      p_id: data.entityId,
    });
    if (permissionError || permitted !== true)
      throw new ActionError("Record not found or upload not permitted.", "forbidden");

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
    assertWritable(ctx);
    const data = parseInput(
      uploadRequestSchema.extend({ path: z.string().max(600), noteId: z.uuid().optional() }),
      input,
    );
    if (!data.path.startsWith(`${ctx.organization.id}/${data.entity}/${data.entityId}/`))
      throw new ActionError("Invalid upload path.", "forbidden");
    const supabase = await createClient();
    const { data: allowed, error: permissionError } = await supabase.rpc("workspace_can_attach", {
      p_org: ctx.organization.id,
      p_entity: data.entity,
      p_id: data.entityId,
    });
    if (permissionError || allowed !== true) throw new ActionError("Upload not permitted.", "forbidden");
    const existing = await supabase
      .from("attachments")
      .select("id")
      .eq("organization_id", ctx.organization.id)
      .eq("storage_path", data.path)
      .maybeSingle();
    if (existing.error || existing.data)
      throw new ActionError("This file is already registered or unavailable.", "forbidden");

    if (integrations.serviceRole) {
      const admin = createAdminClient();
      const { data: blob, error } = await admin.storage.from("crm-files").download(data.path);
      if (error || !blob) throw new ActionError("Upload not found.", "not_found");
      const head = new Uint8Array(await blob.slice(0, 1024).arrayBuffer());
      if (blob.size !== data.size || !sniffMatches(data.mimeType, head)) {
        // Do not delete an arbitrary object based only on client-provided size or MIME.
        throw new ActionError("The uploaded file failed validation and was not registered.", "invalid_file");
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
        // The database checks that the note is the caller's own and belongs to the same record.
        ...(data.noteId ? { note_id: data.noteId } : {}),
      }),
      "registerAttachment",
    );
    return undefined;
  }, "File uploaded");
}

export async function getAttachmentUrl(attachmentId: string) {
  return runAction(async () => {
    const ctx = await getWorkspace();
    const supabase = await createClient();
    const { data: row } = await supabase
      .from("attachments")
      .select("storage_path, file_name")
      .eq("id", z.string().uuid().parse(attachmentId))
      .eq("organization_id", ctx.organization.id)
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
    const ctx = await getWorkspace();
    assertWritable(ctx);
    const supabase = await createClient();
    const { data } = await supabase
      .from("attachments")
      .update({ deleted_at: new Date().toISOString() })
      .eq("id", z.string().uuid().parse(attachmentId))
      .eq("organization_id", ctx.organization.id)
      .select("storage_path");
    if (!data?.length) throw new ActionError("You cannot delete this file.", "forbidden");
    // Storage rules hide a file as soon as its row is marked deleted, so the caller's own client can no longer
    // remove it. The update above already proved the right to delete, and paths are unique within the workspace.
    const storage = integrations.serviceRole ? createAdminClient() : supabase;
    const { data: removed, error } = await storage.storage.from("crm-files").remove([data[0]!.storage_path]);
    if (error || !removed?.length) logger.warn("deleted attachment left in storage", { attachmentId });
    return undefined;
  });
}
