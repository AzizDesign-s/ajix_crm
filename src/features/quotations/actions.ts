"use server";

import { getLocale, getTranslations } from "next-intl/server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createHash } from "node:crypto";
import { renderTemplate, sendEmail } from "@/lib/email/resend";
import { ActionError, parseInput, runAction, unwrap } from "@/lib/actions";
import { getAccessSummary } from "@/lib/auth/session";
import { getWorkspace } from "@/lib/auth/workspace";
import { canWrite } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { quotationSchema } from "@/lib/validation/schemas";
import { rateLimit } from "@/lib/security/rate-limit";
import { quotationEmailDraft, quotationEmailProof } from "./quotation-email-proof-model";
import { buildQuotationPdf } from "./pdf";
import { assertActiveWorkspaceRecord } from "@/features/records/active-workspace-record";

const id = (v: string) => z.string().uuid().parse(v);
const revalidate = (quotationId: string) => revalidatePath(`/[locale]/app/quotations/${quotationId}`, "page");

export async function createQuotationAction(input: unknown) {
  return runAction(async () => {
    const ctx = await getWorkspace();
    if (!canWrite(ctx, "quotations.create"))
      throw new ActionError("You do not have permission to create quotations.", "forbidden");
    const data = parseInput(quotationSchema, input);
    const supabase = await createClient();
    const quotationId = unwrap(
      await supabase.rpc("create_quotation", {
        p_org: ctx.organization.id,
        p_payload: {
          ...data,
          validity_days:
            data.valid_until && data.issue_date
              ? Math.max(1, Math.round((Date.parse(data.valid_until) - Date.parse(data.issue_date)) / 86400000))
              : undefined,
        },
      }),
      "createQuotation",
    ) as string;
    return { id: quotationId };
  }, "Quotation created");
}

export async function saveQuotationDraftAction(quotationId: string, input: unknown) {
  return runAction(async () => {
    await assertActiveWorkspaceRecord("quotations", quotationId);
    const data = parseInput(quotationSchema, input);
    const supabase = await createClient();
    unwrap(
      await supabase.rpc("save_quotation_draft", { p_quotation_id: id(quotationId), p_payload: data }),
      "saveDraft",
    );
    revalidate(quotationId);
    return { id: quotationId };
  }, "Draft saved");
}

export async function submitQuotationAction(quotationId: string) {
  return runAction(async () => {
    await assertActiveWorkspaceRecord("quotations", quotationId);
    const supabase = await createClient();
    const status = unwrap(
      await supabase.rpc("submit_quotation", { p_quotation_id: id(quotationId) }),
      "submitQuotation",
    ) as string;
    revalidate(quotationId);
    return status;
  });
}

export async function decideQuotationAction(
  quotationId: string,
  decision: "approved" | "changes_requested" | "rejected",
  comment?: string,
) {
  return runAction(async () => {
    await assertActiveWorkspaceRecord("quotations", quotationId);
    const supabase = await createClient();
    unwrap(
      await supabase.rpc("decide_quotation", {
        p_quotation_id: id(quotationId),
        p_decision: z.enum(["approved", "changes_requested", "rejected"]).parse(decision),
        p_comment: comment?.slice(0, 2000) ?? null,
      }),
      "decideQuotation",
    );
    revalidate(quotationId);
    return undefined;
  });
}

export async function markQuotationSentAction(quotationId: string) {
  return runAction(async () => {
    await assertActiveWorkspaceRecord("quotations", quotationId);
    const supabase = await createClient();
    unwrap(
      await supabase.rpc("mark_quotation_sent", { p_quotation_id: id(quotationId), p_channel: "manual" }),
      "markSent",
    );
    revalidate(quotationId);
    return undefined;
  });
}

export async function recordQuotationResponseAction(
  quotationId: string,
  versionId: string,
  event: "accepted" | "declined" | "revision_requested",
  notes?: string,
) {
  return runAction(async () => {
    const ctx = await getWorkspace();
    await assertActiveWorkspaceRecord("quotations", quotationId);
    const supabase = await createClient();
    unwrap(
      await supabase.rpc("workspace_record_quotation_response", {
        p_org: ctx.organization.id,
        p_version: id(versionId),
        p_quotation_id: id(quotationId),
        p_event: z.enum(["accepted", "declined", "revision_requested"]).parse(event),
        p_notes: notes?.trim().slice(0, 2000) || null,
      }),
      "recordResponse",
    );
    revalidate(quotationId);
    return undefined;
  });
}

export async function createRevisionAction(quotationId: string, reason?: string) {
  return runAction(async () => {
    await assertActiveWorkspaceRecord("quotations", quotationId);
    const supabase = await createClient();
    unwrap(
      await supabase.rpc("create_quotation_revision", { p_quotation_id: id(quotationId), p_reason: reason ?? null }),
      "createRevision",
    );
    revalidate(quotationId);
    return undefined;
  }, "Revision created");
}

export async function duplicateQuotationAction(quotationId: string, versionId: string) {
  return runAction(async () => {
    await assertActiveWorkspaceRecord("quotations", quotationId);
    const supabase = await createClient();
    const newId = unwrap(
      await supabase.rpc("workspace_duplicate_quotation_draft", {
        p_org: (await getWorkspace()).organization.id,
        p_quotation: id(quotationId),
        p_version: id(versionId),
      }),
      "duplicateQuotation",
    ) as string;
    return { id: newId };
  }, "Quotation duplicated");
}

export async function deleteQuotationAction(quotationId: string) {
  return runAction(async () => {
    await assertActiveWorkspaceRecord("quotations", quotationId);
    const supabase = await createClient();
    const { data } = await supabase
      .from("quotations")
      .update({ deleted_at: new Date().toISOString() })
      .eq("id", id(quotationId))
      .eq("internal_status", "draft")
      .select("id");
    if (!data?.length) throw new ActionError("Only draft quotations you can edit may be deleted.", "forbidden");
    return undefined;
  });
}

/** Dispatch exactly one approved PDF, then track the trusted receipt using current caller authority. */
export async function emailQuotationAction(quotationId: string, input: unknown) {
  return runAction(async () => {
    const ctx = await getWorkspace();
    if (!canWrite(ctx, "quotations.send"))
      throw new ActionError("You do not have permission to send quotations.", "forbidden");
    const data = parseInput(quotationEmailDraft.extend({ request_id: z.uuid() }), input);
    const quoteId = id(quotationId);
    if (!(await rateLimit(`email:${ctx.userId}`, 60, 3600)))
      throw new ActionError("Hourly email limit reached.", "rate_limited");
    const [supabase, t, tcom] = await Promise.all([
      createClient(),
      getTranslations("quotations"),
      getTranslations("communication"),
    ]);
    const proofArgs = {
      p_org: ctx.organization.id,
      p_quote: quoteId,
      p_version: data.versionId,
      p_to: data.to,
      p_manual: data.manual,
    };
    const check = async () => {
      const checked = await supabase.rpc("workspace_quotation_email_preflight", proofArgs);
      const proof = quotationEmailProof.safeParse(checked.data);
      if (checked.error || !proof.success || proof.data.to !== data.to || proof.data.versionId !== data.versionId)
        throw new ActionError(t("emailRecipientUnavailable"), "recipient_unavailable");
      return proof.data;
    };
    const initial = await check();
    const digest = (value: unknown) => createHash("sha256").update(JSON.stringify(value)).digest("hex");
    const draftHash = digest([quoteId, data.versionId, data.to, data.subject, data.message, data.locale, data.manual]);
    const stateSchema = z.discriminatedUnion("state", [
      z.object({ state: z.enum(["claimed", "accepted_untracked"]), attemptId: z.uuid() }),
      z.object({
        state: z.enum(["ready", "tracked", "unknown", "conflict", "unavailable", "not_configured", "cancelled"]),
      }),
    ]);
    const status = async (renderHash: string | null) => {
      const response = await supabase.rpc("workspace_quotation_email_attempt", {
        ...proofArgs,
        p_request: data.request_id,
        p_draft_hash: draftHash,
        p_render_hash: renderHash,
      });
      const parsed = stateSchema.safeParse(response.data);
      if (response.error || !parsed.success)
        throw new ActionError(tcom("submissionUnavailable"), "submission_unavailable");
      return parsed.data;
    };
    const track = async (attemptId: string) => {
      const result = await Promise.resolve(
        supabase.rpc("workspace_quotation_email_track", { ...proofArgs, p_attempt: attemptId }),
      ).catch(() => null);
      revalidate(quoteId);
      if (!result || result.error || result.data !== true)
        throw new ActionError(t("emailAcceptedTrackingIncomplete"), "delivery_accepted_tracking_incomplete");
    };
    const handleExisting = async (state: z.infer<typeof stateSchema>) => {
      if (state.state === "tracked") return true;
      if (state.state === "accepted_untracked") {
        await track(state.attemptId);
        return true;
      }
      if (state.state === "unknown") throw new ActionError(tcom("submissionUnknown"), "submission_unknown");
      if (state.state === "not_configured") throw new ActionError(tcom("notConfiguredStatus"), "not_configured");
      if (state.state === "unavailable") throw new ActionError(t("emailRecipientUnavailable"), "recipient_unavailable");
      if (state.state === "conflict" || state.state === "cancelled")
        throw new ActionError(tcom("submissionConflict"), "submission_conflict");
      return false;
    };
    // Look up a previous trusted receipt before rendering again; PDF metadata may change between invocations.
    const prior = await status(null);
    if (await handleExisting(prior)) return { reused: true };
    if (prior.state !== "ready") throw new ActionError(tcom("submissionUnavailable"), "submission_unavailable");
    let admin: ReturnType<typeof createAdminClient>;
    try {
      admin = createAdminClient();
    } catch {
      throw new ActionError(tcom("submissionUnavailable"), "submission_unavailable");
    }
    const [pdf, summary] = await Promise.all([
      buildQuotationPdf(ctx, quoteId, data.locale, data.versionId),
      getAccessSummary(),
    ]);
    if (!pdf || pdf.quote.current_version_id !== data.versionId || pdf.version.status !== "approved")
      throw new ActionError(t("emailRecipientUnavailable"), "recipient_unavailable");
    const recipient = await check();
    if (digest(recipient) !== digest(initial))
      throw new ActionError(t("emailRecipientUnavailable"), "recipient_unavailable");
    const body = renderTemplate(data.message || "Please find the attached quotation.", {
      full_name: recipient.fullName ?? "",
      sender_name: summary?.full_name ?? "",
      organization: ctx.organization.name,
    });
    const message = {
      to: recipient.to,
      subject: data.subject,
      text: body.text,
      html: body.html,
      replyTo: summary?.email,
      attachments: [{ filename: pdf.fileName, content: pdf.buffer }],
    };
    const renderHash = digest([
      message.to,
      message.subject,
      message.text,
      message.html,
      message.replyTo,
      pdf.fileName,
      createHash("sha256").update(pdf.buffer).digest("hex"),
    ]);
    const claim = await status(renderHash);
    if (await handleExisting(claim)) return { reused: true };
    if (claim.state !== "claimed") throw new ActionError(tcom("submissionUnavailable"), "submission_unavailable");
    const attemptId = claim.attemptId;
    const receipt = async (
      state: "accepted_untracked" | "unknown" | "not_configured" | "cancelled",
      providerId: string | null = null,
    ) => {
      try {
        const result = await admin.rpc("workspace_quotation_email_receipt", {
          p_org: ctx.organization.id,
          p_actor: ctx.userId,
          p_attempt: attemptId,
          p_render_hash: renderHash,
          p_to: recipient.to,
          p_state: state,
          p_subject: data.subject,
          p_preview: body.text.slice(0, 500),
          p_provider_id: providerId,
        });
        return !result.error && result.data === true;
      } catch {
        return false;
      }
    };
    // Final proof after claim; no stale approved version, changed recipient, revoked permission or opt-out dispatch.
    try {
      if (digest(await check()) !== digest(recipient))
        throw new ActionError(t("emailRecipientUnavailable"), "recipient_unavailable");
    } catch {
      await receipt("cancelled");
      throw new ActionError(t("emailRecipientUnavailable"), "recipient_unavailable");
    }
    let result;
    try {
      result = await sendEmail(message, `quotation-email-${attemptId}`);
    } catch {
      await receipt("unknown");
      throw new ActionError(tcom("submissionUnknown"), "submission_unknown");
    }
    if (result.status === "failed" || (result.status === "sent" && !result.id)) {
      await receipt("unknown");
      throw new ActionError(tcom("submissionUnknown"), "submission_unknown");
    }
    if (result.status === "not_configured") {
      await receipt("not_configured");
      throw new ActionError(tcom("notConfiguredStatus"), "not_configured");
    }
    // Preserve accepted-but-untracked as a distinct durable state. Never make another provider call to recover tracking.
    if (!(await receipt("accepted_untracked", result.id))) {
      revalidate(quoteId);
      throw new ActionError(t("emailAcceptedTrackingIncomplete"), "delivery_accepted_tracking_incomplete");
    }
    await track(attemptId);
    return { reused: false };
  }, "Quotation email accepted by provider; delivery not verified");
}
export async function currentLocale() {
  return (await getLocale()) as "en" | "ar";
}
