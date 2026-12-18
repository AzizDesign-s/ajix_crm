"use server";

import { getLocale } from "next-intl/server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { renderTemplate, sendEmail } from "@/lib/email/resend";
import { ActionError, parseInput, runAction, unwrap } from "@/lib/actions";
import { getAccessSummary } from "@/lib/auth/session";
import { getWorkspace } from "@/lib/auth/workspace";
import { canWrite } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { quotationSchema } from "@/lib/validation/schemas";
import { buildQuotationPdf } from "./pdf";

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
  event: "accepted" | "declined" | "revision_requested",
  notes?: string,
) {
  return runAction(async () => {
    const supabase = await createClient();
    unwrap(
      await supabase.rpc("record_quotation_response", {
        p_quotation_id: id(quotationId),
        p_event: z.enum(["accepted", "declined", "revision_requested"]).parse(event),
        p_notes: notes ?? null,
      }),
      "recordResponse",
    );
    revalidate(quotationId);
    return undefined;
  });
}

export async function createRevisionAction(quotationId: string, reason?: string) {
  return runAction(async () => {
    const supabase = await createClient();
    unwrap(
      await supabase.rpc("create_quotation_revision", { p_quotation_id: id(quotationId), p_reason: reason ?? null }),
      "createRevision",
    );
    revalidate(quotationId);
    return undefined;
  }, "Revision created");
}

export async function duplicateQuotationAction(quotationId: string) {
  return runAction(async () => {
    const supabase = await createClient();
    const newId = unwrap(
      await supabase.rpc("duplicate_quotation", { p_quotation_id: id(quotationId) }),
      "duplicateQuotation",
    ) as string;
    return { id: newId };
  }, "Quotation duplicated");
}

export async function deleteQuotationAction(quotationId: string) {
  return runAction(async () => {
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

const emailSchema = z.object({
  to: z.string().trim().toLowerCase().email(),
  subject: z.string().trim().min(1).max(200),
  message: z.string().max(5000).default(""),
  locale: z.enum(["en", "ar"]).default("en"),
});

/** Generates the PDF, emails it through Resend, logs the email, then records the quotation as sent. */
export async function emailQuotationAction(quotationId: string, input: unknown) {
  return runAction(async () => {
    const ctx = await getWorkspace();
    if (!canWrite(ctx, "quotations.send"))
      throw new ActionError("You do not have permission to send quotations.", "forbidden");
    const data = parseInput(emailSchema, input);
    const pdf = await buildQuotationPdf(id(quotationId), data.locale);
    if (!pdf) throw new ActionError("Quotation not found.", "not_found");
    if (pdf.quote.internal_status !== "approved")
      throw new ActionError("Only approved quotations can be sent to the customer.", "rule");
    const summary = await getAccessSummary();
    const body = renderTemplate(data.message || "Please find the attached quotation.", {
      full_name: pdf.contact?.full_name ?? "",
      sender_name: summary?.full_name ?? "",
      organization: ctx.organization.name,
    });
    const result = await sendEmail({
      to: data.to,
      subject: data.subject,
      text: body.text,
      html: body.html,
      replyTo: summary?.email,
      attachments: [{ filename: pdf.fileName, content: pdf.buffer }],
    });
    const supabase = await createClient();
    await supabase.from("email_logs").insert({
      organization_id: ctx.organization.id,
      to_email: data.to,
      subject: data.subject,
      body_preview: body.text.slice(0, 500),
      status: result.status === "sent" ? "sent" : result.status === "not_configured" ? "not_configured" : "failed",
      provider_message_id: result.status === "sent" ? result.id : null,
      error: result.status === "failed" ? result.error : null,
      quotation_id: quotationId,
      sent_by: ctx.userId,
    });
    if (result.status === "not_configured")
      throw new ActionError(
        "Email delivery is not configured. Download the PDF and send it manually, then use “Mark as sent”.",
        "not_configured",
      );
    if (result.status === "failed")
      throw new ActionError("The email could not be sent. Please try again.", "email_failed");
    unwrap(
      await supabase.rpc("mark_quotation_sent", { p_quotation_id: quotationId, p_channel: "email" }),
      "markSentEmail",
    );
    revalidate(quotationId);
    return undefined;
  }, "Quotation emailed");
}

export async function currentLocale() {
  return (await getLocale()) as "en" | "ar";
}
