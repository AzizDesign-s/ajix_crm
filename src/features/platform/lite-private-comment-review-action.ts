"use server";

import { getTranslations } from "next-intl/server";
import { createClient } from "@/lib/supabase/server";
import type { ActionResult } from "@/lib/errors";
import {
  liteCommentReviewInput,
  liteCommentReviewSelection,
  liteCommentReviewSnapshot,
  liteCommentReviewStatus,
  type LiteCommentReviewSnapshot,
} from "./lite-private-comment-review-model";

export async function previewLitePrivateCommentReview(
  input: unknown,
): Promise<ActionResult<LiteCommentReviewSnapshot>> {
  const t = await getTranslations("litePrivateCommentReview");
  const selection = liteCommentReviewSelection.safeParse(input);
  if (!selection.success) return { ok: false, error: t("unavailable") };
  const d = selection.data;
  const response = await (
    await createClient()
  ).rpc("preview_lite_private_comment_review", {
    p_org: d.organization,
    p_subscription: d.subscription,
    p_member: d.member,
  });
  const v = liteCommentReviewSnapshot.safeParse(response.error ? null : response.data);
  return v.success ? { ok: true, data: v.data, message: t("previewed") } : { ok: false, error: t("unavailable") };
}
export async function saveLitePrivateCommentReview(input: unknown): Promise<ActionResult> {
  const t = await getTranslations("litePrivateCommentReview");
  const request = liteCommentReviewInput.safeParse(input);
  if (!request.success) return { ok: false, error: t("unavailable") };
  const d = request.data,
    s = d.snapshot;
  const response = await (
    await createClient()
  ).rpc("set_lite_private_comment_review", {
    p_org: d.organization,
    p_subscription: d.subscription,
    p_member: d.member,
    p_version: s.version,
    p_approval: s.approval,
    p_assigned_at: s.assigned_at,
    p_granted_at: s.granted_at,
    p_expected_revision: s.revision,
    p_enable: d.enable,
    p_confirm: true,
  });
  if (response.error)
    return {
      ok: false,
      error: t(response.error.code === "40001" || response.error.code === "55P03" ? "conflict" : "unavailable"),
    };
  const result = liteCommentReviewStatus.safeParse(response.data);
  return result.success && ["enabled", "revoked", "unchanged"].includes(result.data)
    ? { ok: true, data: undefined, message: t(result.data) }
    : { ok: false, error: t(result.success ? result.data : "unavailable") };
}
