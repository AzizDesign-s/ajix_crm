"use server";

import { z } from "zod";
import { ActionError, parseInput, runAction, unwrap } from "@/lib/actions";
import { renderTemplate, sendEmail } from "@/lib/email/resend";
import { getAccessSummary } from "@/lib/auth/session";
import { getWorkspace } from "@/lib/auth/workspace";
import { canWrite } from "@/lib/permissions";
import { rateLimit } from "@/lib/security/rate-limit";
import { createClient } from "@/lib/supabase/server";
import { composeEmailSchema, emailTemplateSchema } from "@/lib/validation/schemas";

export async function sendCrmEmail(input: unknown) {
  return runAction(async () => {
    const ctx = await getWorkspace();
    if (!canWrite(ctx, "communication.send"))
      throw new ActionError("You do not have permission to send emails.", "forbidden");
    if (!(await rateLimit(`email:${ctx.userId}`, 60, 3600)))
      throw new ActionError("Hourly email limit reached.", "rate_limited");
    const data = parseInput(composeEmailSchema, input);
    const supabase = await createClient();
    let recipient: { first_name?: string; last_name?: string | null; full_name?: string; company?: string | null } = {};
    if (data.lead_id) {
      const { data: l } = await supabase
        .from("leads")
        .select("first_name, last_name, full_name, company_name")
        .eq("id", data.lead_id)
        .maybeSingle();
      if (!l) throw new ActionError("Lead not found.", "not_found");
      recipient = { ...l, company: l.company_name };
    } else if (data.contact_id) {
      const { data: c } = await supabase
        .from("contacts")
        .select("first_name, last_name, full_name, companies(name)")
        .eq("id", data.contact_id)
        .maybeSingle();
      if (!c) throw new ActionError("Contact not found.", "not_found");
      recipient = { ...c, company: (c.companies as unknown as { name: string } | null)?.name ?? null };
    }
    const summary = await getAccessSummary();
    const vars = {
      first_name: recipient.first_name ?? "",
      last_name: recipient.last_name ?? "",
      full_name: recipient.full_name ?? "",
      company: recipient.company ?? "",
      sender_name: summary?.full_name ?? "",
      organization: ctx.organization.name,
    };
    const subject = renderTemplate(data.subject, vars).text;
    const body = renderTemplate(data.body, vars);
    const result = await sendEmail({ to: data.to, subject, text: body.text, html: body.html, replyTo: summary?.email });
    unwrap(
      await supabase.from("email_logs").insert({
        organization_id: ctx.organization.id,
        to_email: data.to,
        subject,
        body_preview: body.text.slice(0, 500),
        template_id: data.template_id ?? null,
        status: result.status === "sent" ? "sent" : result.status === "not_configured" ? "not_configured" : "failed",
        provider_message_id: result.status === "sent" ? result.id : null,
        error: result.status === "failed" ? result.error : null,
        lead_id: data.lead_id ?? null,
        contact_id: data.contact_id ?? null,
        deal_id: data.deal_id ?? null,
        sent_by: ctx.userId,
      }),
      "emailLog",
    );
    if (result.status === "not_configured")
      throw new ActionError("Email delivery is not configured. The message was logged but not sent.", "not_configured");
    if (result.status === "failed") throw new ActionError("The email could not be sent.", "email_failed");
    if (data.lead_id || data.contact_id) {
      await supabase.from("activities").insert({
        organization_id: ctx.organization.id,
        type: "email",
        subject,
        status: "completed",
        direction: "outbound",
        completed_at: new Date().toISOString(),
        lead_id: data.lead_id ?? null,
        contact_id: data.contact_id ?? null,
        deal_id: data.deal_id ?? null,
        owner_id: ctx.userId,
      });
    }
    return undefined;
  }, "Email sent");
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
