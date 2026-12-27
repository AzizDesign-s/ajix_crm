"use server";

import { z } from "zod";
import { createHash } from "node:crypto";
import { getTranslations } from "next-intl/server";
import { emailRecipientProof } from "./email-recipient-model";
import { ActionError, parseInput, runAction, unwrap } from "@/lib/actions";
import { renderTemplate, sendEmail } from "@/lib/email/resend";
import { getAccessSummary } from "@/lib/auth/session";
import { getWorkspace } from "@/lib/auth/workspace";
import { canWrite } from "@/lib/permissions";
import { rateLimit } from "@/lib/security/rate-limit";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { composeEmailSchema, emailTemplateSchema } from "@/lib/validation/schemas";

export async function sendCrmEmail(input: unknown) {
  return runAction(async () => {
    const ctx = await getWorkspace();
    if (!canWrite(ctx, "communication.send"))
      throw new ActionError("You do not have permission to send emails.", "forbidden");
    const data = parseInput(composeEmailSchema.extend({ request_id: z.uuid() }), input);
    const t = await getTranslations("communication");
    // Composer has no relationship picker for a deal. Never attach a guessed deal or two people.
    if (data.deal_id || (data.lead_id && data.contact_id))
      throw new ActionError(t("recipientUnavailable"), "recipient_unavailable");
    if (!(await rateLimit(`email:${ctx.userId}`, 60, 3600)))
      throw new ActionError("Hourly email limit reached.", "rate_limited");
    const [supabase, summary] = await Promise.all([createClient(), getAccessSummary()]);
    // This is the last read before delivery. The same current-row/database check applies to
    // manual opt-out handling and linked identity, scope, stored email and contactability.
    const checked = await supabase.rpc("workspace_email_recipient_check", {
      p_org: ctx.organization.id,
      p_to: data.to,
      p_lead: data.lead_id ?? null,
      p_contact: data.contact_id ?? null,
      p_template: data.template_id ?? null,
    });
    const recipient = emailRecipientProof.safeParse(checked.data);
    if (checked.error || !recipient.success || recipient.data.to !== data.to)
      throw new ActionError(t("recipientUnavailable"), "recipient_unavailable");
    const vars = {
      first_name: recipient.data.firstName ?? "",
      last_name: recipient.data.lastName ?? "",
      full_name: recipient.data.fullName ?? "",
      company: recipient.data.company ?? "",
      sender_name: summary?.full_name ?? "",
      organization: ctx.organization.name,
    };
    const subject = renderTemplate(data.subject, vars).text;
    const body = renderTemplate(data.body, vars);
    // Receipt completion needs the trusted backend; never dispatch if the journal cannot be finalized safely.
    let admin: ReturnType<typeof createAdminClient>;
    try {
      admin = createAdminClient();
    } catch {
      throw new ActionError(t("submissionUnavailable"), "submission_unavailable");
    }
    const digest = (value: unknown) => createHash("sha256").update(JSON.stringify(value)).digest("hex");
    const draftHash = digest([data.to, data.subject, data.body, data.template_id, data.lead_id, data.contact_id]);
    const message = {
      to: recipient.data.to,
      subject,
      text: body.text,
      html: body.html,
      replyTo: summary?.email,
    };
    const renderHash = digest(message);
    const identity = {
      p_org: ctx.organization.id,
      p_to: data.to,
      p_lead: data.lead_id ?? null,
      p_contact: data.contact_id ?? null,
      p_template: data.template_id ?? null,
    };
    const claimResult = await supabase.rpc("workspace_email_attempt_claim", {
      ...identity,
      p_request: data.request_id,
      p_draft_hash: draftHash,
      p_render_hash: renderHash,
    });
    const claim = z
      .discriminatedUnion("state", [
        z.object({ state: z.literal("claimed"), attemptId: z.uuid() }),
        z.object({ state: z.enum(["accepted", "unknown", "conflict", "unavailable", "not_configured", "cancelled"]) }),
      ])
      .safeParse(claimResult.data);
    if (claimResult.error || !claim.success)
      throw new ActionError(t("submissionUnavailable"), "submission_unavailable");
    if (claim.data.state === "accepted") return { reused: true };
    if (claim.data.state === "unknown") throw new ActionError(t("submissionUnknown"), "submission_unknown");
    if (claim.data.state === "not_configured") throw new ActionError(t("notConfiguredStatus"), "not_configured");
    if (claim.data.state !== "claimed") throw new ActionError(t("submissionConflict"), "submission_conflict");
    const attemptId = claim.data.attemptId;
    const finish = async (
      state: "accepted" | "unknown" | "not_configured" | "cancelled",
      providerId: string | null = null,
    ) => {
      try {
        const response = await admin.rpc("workspace_email_attempt_finish", {
          p_org: ctx.organization.id,
          p_actor: ctx.userId,
          p_attempt: attemptId,
          p_render_hash: renderHash,
          p_state: state,
          p_subject: subject,
          p_preview: body.text.slice(0, 500),
          p_provider_id: providerId,
        });
        return !response.error && response.data === true;
      } catch {
        return false;
      }
    };
    // Revalidate the exact recipient and rendered variables after the lock/claim, immediately before dispatch.
    // An authorization/record edit at this boundary must not send the stale draft.
    const latest = await Promise.resolve(supabase.rpc("workspace_email_recipient_check", identity)).catch(() => null);
    const fresh = emailRecipientProof.safeParse(latest?.data);
    if (!latest || latest.error || !fresh.success || digest(fresh.data) !== digest(recipient.data)) {
      await finish("cancelled");
      throw new ActionError(t("recipientUnavailable"), "recipient_unavailable");
    }
    let result;
    try {
      result = await sendEmail(message, `crm-email-${attemptId}`);
    } catch {
      await finish("unknown");
      throw new ActionError(t("submissionUnknown"), "submission_unknown");
    }
    // Resend failure/exception has no conclusive mailbox receipt. Conservatively hold for review.
    if (result.status === "failed") {
      await finish("unknown");
      throw new ActionError(t("submissionUnknown"), "submission_unknown");
    }
    const completed = await finish(
      result.status === "sent" && result.id
        ? "accepted"
        : result.status === "not_configured"
          ? "not_configured"
          : "unknown",
      result.status === "sent" && result.id ? result.id : null,
    );
    if (!completed || (result.status === "sent" && !result.id))
      throw new ActionError(t("submissionUnknown"), "submission_unknown");
    if (result.status === "not_configured") throw new ActionError(t("notConfiguredStatus"), "not_configured");
    if (data.lead_id || data.contact_id) {
      await Promise.resolve(
        supabase.from("activities").insert({
          organization_id: ctx.organization.id,
          type: "email",
          subject,
          status: "completed",
          direction: "outbound",
          completed_at: new Date().toISOString(),
          lead_id: data.lead_id ?? null,
          contact_id: data.contact_id ?? null,
          deal_id: null,
          owner_id: ctx.userId,
        }),
      ).catch(() => undefined);
    }
    return { reused: false };
  }, "Email accepted by provider; delivery not verified");
}

export async function saveEmailTemplate(input: Record<string, unknown>, id?: string) {
  return runAction(async () => {
    const ctx = await getWorkspace();
    const data = parseInput(emailTemplateSchema, input);
    const supabase = await createClient();
    if (id) {
      unwrap(
        await supabase.from("email_templates").update(data).eq("id", z.string().uuid().parse(id)).select("id").single(),
        "updateTemplate",
      );
      return { id };
    }
    const created = unwrap(
      await supabase
        .from("email_templates")
        .insert({ ...data, organization_id: ctx.organization.id, created_by: ctx.userId })
        .select("id")
        .single(),
      "createTemplate",
    );
    return { id: created.id as string };
  }, "Template saved");
}

export async function deleteEmailTemplate(id: string) {
  return runAction(async () => {
    const supabase = await createClient();
    const { data } = await supabase.from("email_templates").delete().eq("id", z.string().uuid().parse(id)).select("id");
    if (!data?.length) throw new ActionError("You cannot delete this template.", "forbidden");
    return undefined;
  });
}
