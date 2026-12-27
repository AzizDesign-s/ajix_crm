"use server";

import { getTranslations } from "next-intl/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import type { ActionResult } from "@/lib/errors";
import { privateTaskCommentRequest } from "./private-task-comment-model";

const resultSchema = z.strictObject({ id: z.uuid() });
export async function changeLitePrivateComment(input: unknown): Promise<ActionResult> {
  const t = await getTranslations("litePrivateComments");
  const val = privateTaskCommentRequest.safeParse(input);
  if (!val.success) return { ok: false, error: t("invalid") };
  try {
    const db = await createClient();
    const { data: session } = await db.auth.getClaims();
    if (session?.claims.aal !== "aal2") return { ok: false, error: t("unavailable") };
    const r = val.data;
    // RPC enforces current license, opt-in, scope and parent ownership. Avoid
    // runAction here: no outbound job runner should run for this private comment.
    const result = await db.rpc("workspace_lite_private_task_comments", {
      p_org: r.workspace,
      p_task: r.task,
      p_operation: r.operation,
      p_comment: r.comment,
      p_body: "body" in r ? r.body : null,
      p_expected: "expected" in r ? r.expected : null,
    });
    if (result.error?.code === "40001" || result.error?.code === "55P03") return { ok: false, error: t("conflict") };
    if (result.error || !resultSchema.safeParse(result.data).success) return { ok: false, error: t("unavailable") };
    return { ok: true, data: undefined, message: t("saved") };
  } catch {
    return { ok: false, error: t("unavailable") };
  }
}
