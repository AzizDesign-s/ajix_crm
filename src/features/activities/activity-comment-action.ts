"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { resolveWorkspace } from "@/lib/auth/workspace";
import { createClient } from "@/lib/supabase/server";

export async function changeActivityComment(input: unknown) {
  const schema = z.strictObject({
    activity: z.uuid(),
    operation: z.enum(["add", "edit", "remove"]),
    parent: z.uuid().optional(),
    comment: z.uuid().optional(),
    body: z.string().trim().min(1).max(2000).optional(),
    expected: z.string().max(80).optional(),
  });
  const parsed = schema.safeParse(input);
  if (!parsed.success) return false;
  if (parsed.data.parent && parsed.data.operation !== "add") return false;
  const resolved = await resolveWorkspace();
  if (!resolved.ok) return false;
  const d = parsed.data;
  const db = await createClient();
  if (d.parent) {
    const reply = await db.rpc("workspace_reply_to_comment", {
      p_org: resolved.ctx.organization.id,
      p_activity: d.activity,
      p_parent: d.parent,
      p_comment: d.comment ?? null,
      p_body: d.body ?? null,
    });
    if (reply.error || !reply.data?.id) return false;
    revalidatePath("/[locale]/app/activities/[id]", "page");
    return true;
  }
  const { data, error } = await db.rpc("workspace_activity_comments", {
    p_org: resolved.ctx.organization.id,
    p_activity: d.activity,
    p_operation: d.operation,
    p_comment: d.comment ?? null,
    p_body: d.body ?? null,
    p_expected: d.expected ?? null,
  });
  if (error || !data?.id) return false;
  revalidatePath("/[locale]/app/activities/[id]", "page");
  return true;
}
