"use server";

import { z } from "zod";
import { getTranslations } from "next-intl/server";
import { revalidatePath } from "next/cache";
import { getWorkspace } from "@/lib/auth/workspace";
import { canWrite } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { quoteSubmissionQuery, submissionStatusRows, type SubmissionStatusResult } from "./submission-status-model";

// Status lookups are read-only. Deliberately do not use mutation runAction (which can drain automation).
export async function loadDirectSubmissionStatus(workspaceId: string): Promise<SubmissionStatusResult> {
  const t = await getTranslations("submissionStatus");
  try {
    const ctx = await getWorkspace();
    if (
      !z.uuid().safeParse(workspaceId).success ||
      ctx.organization.id !== workspaceId ||
      !canWrite(ctx, "communication.send")
    )
      return { ok: false, error: t("unavailable") };
    const supabase = await createClient();
    const result = await supabase.rpc("workspace_email_submission_status", { p_org: ctx.organization.id });
    const rows = submissionStatusRows.safeParse(result.data);
    if (result.error || !rows.success) return { ok: false, error: t("unavailable") };
    return { ok: true, rows: rows.data };
  } catch {
    return { ok: false, error: t("unavailable") };
  }
}

export async function loadQuotationSubmissionStatus(input: unknown): Promise<SubmissionStatusResult> {
  const t = await getTranslations("submissionStatus");
  const data = quoteSubmissionQuery.safeParse(input);
  if (!data.success) return { ok: false, error: t("unavailable") };
  try {
    const ctx = await getWorkspace();
    if (ctx.organization.id !== data.data.workspaceId || !canWrite(ctx, "quotations.send"))
      return { ok: false, error: t("unavailable") };
    const supabase = await createClient();
    const result = await supabase.rpc("workspace_quotation_submission_status", {
      p_org: ctx.organization.id,
      p_quote: data.data.quoteId,
      p_version: data.data.versionId,
      p_to: data.data.to,
      p_manual: data.data.manual,
    });
    const rows = submissionStatusRows.safeParse(result.data);
    if (result.error || !rows.success) return { ok: false, error: t("unavailable") };
    return { ok: true, rows: rows.data };
  } catch {
    return { ok: false, error: t("unavailable") };
  }
}

// Only the existing authenticated current-actor exact-version receipt tracker. No provider call, no queue drain.
export async function recoverQuotationSubmission(input: unknown): Promise<{ ok: true } | { ok: false; error: string }> {
  const t = await getTranslations("submissionStatus");
  const data = quoteSubmissionQuery.extend({ attemptId: z.uuid() }).safeParse(input);
  if (!data.success) return { ok: false, error: t("unavailable") };
  try {
    const ctx = await getWorkspace();
    if (ctx.organization.id !== data.data.workspaceId || !canWrite(ctx, "quotations.send"))
      return { ok: false, error: t("unavailable") };
    const supabase = await createClient();
    const result = await supabase.rpc("workspace_quotation_email_track", {
      p_org: ctx.organization.id,
      p_quote: data.data.quoteId,
      p_version: data.data.versionId,
      p_to: data.data.to,
      p_manual: data.data.manual,
      p_attempt: data.data.attemptId,
    });
    if (result.error || result.data !== true) return { ok: false, error: t("recoveryUnavailable") };
    revalidatePath(`/[locale]/app/quotations/${data.data.quoteId}`, "page");
    return { ok: true };
  } catch {
    return { ok: false, error: t("recoveryUnavailable") };
  }
}
