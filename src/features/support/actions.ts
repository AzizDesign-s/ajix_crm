"use server";

import { z } from "zod";
import { ActionError, parseInput, runAction, unwrap } from "@/lib/actions";
import { requirePlatformAction } from "@/lib/auth/platform";
import { getAccessSummary } from "@/lib/auth/session";
import { getWorkspace } from "@/lib/auth/workspace";
import { createClient } from "@/lib/supabase/server";
import { supportAccessRequestSchema, supportTicketSchema } from "@/lib/validation/schemas";

export async function createTicket(input: Record<string, unknown>) {
  return runAction(async () => {
    const ctx = await getWorkspace();
    const data = parseInput(supportTicketSchema, input);
    const supabase = await createClient();
    const id = unwrap(
      await supabase.rpc("create_support_ticket", {
        p_org: ctx.organization.id,
        p_subject: data.subject,
        p_category: data.category,
        p_priority: data.priority,
        p_body: data.body,
      }),
      "createTicket",
    );
    return { id: id as string };
  }, "Ticket created");
}

export async function replyToTicket(ticketId: string, body: string, internal = false) {
  return runAction(async () => {
    const summary = await getAccessSummary();
    if (!summary) throw new ActionError("Your session has expired.", "unauthenticated");
    const supabase = await createClient();
    const text = z.string().trim().min(1, "Write a message").max(10000).parse(body);
    unwrap(
      await supabase.from("support_messages").insert({
        ticket_id: z.string().uuid().parse(ticketId),
        author_id: summary.user_id,
        body: text,
        is_internal: internal,
      }),
      "replyTicket",
    );
    if (summary.platform && !internal) {
      await supabase
        .from("support_tickets")
        .update({ status: "waiting_on_customer" })
        .eq("id", ticketId)
        .in("status", ["open", "in_progress"]);
    }
    return undefined;
  }, "Reply sent");
}

/* ------------------------------ Platform side ----------------------------- */

export async function updateTicket(
  ticketId: string,
  patch: { status?: string; assigned_to?: string | null; priority?: string; resolution?: string },
) {
  return runAction(async () => {
    await requirePlatformAction("support.manage");
    const data = z
      .object({
        status: z.enum(["open", "in_progress", "waiting_on_customer", "resolved", "closed"]).optional(),
        assigned_to: z.string().uuid().nullable().optional(),
        priority: z.enum(["low", "normal", "high", "urgent"]).optional(),
        resolution: z.string().max(2000).optional(),
      })
      .parse(patch);
    const supabase = await createClient();
    const row = { ...data, ...(data.status === "resolved" ? { resolved_at: new Date().toISOString() } : {}) };
    unwrap(
      await supabase
        .from("support_tickets")
        .update(row)
        .eq("id", z.string().uuid().parse(ticketId))
        .select("id")
        .single(),
      "updateTicket",
    );
    return undefined;
  }, "Ticket updated");
}

export async function requestCustomerAccess(input: Record<string, unknown>) {
  return runAction(async () => {
    await requirePlatformAction("support.access_customer_data");
    const data = parseInput(supportAccessRequestSchema, input);
    const supabase = await createClient();
    unwrap(
      await supabase.rpc("request_support_access", {
        p_org: data.organization_id,
        p_ticket: data.ticket_id ?? null,
        p_reason: data.reason,
        p_modules: data.modules,
        p_hours: data.duration_hours,
      }),
      "requestAccess",
    );
    return undefined;
  }, "Access requested — the customer administrator must approve it");
}

export async function revokeAccessGrant(grantId: string) {
  return runAction(async () => {
    const supabase = await createClient();
    unwrap(
      await supabase.rpc("revoke_support_access", { p_grant_id: z.string().uuid().parse(grantId) }),
      "revokeGrant",
    );
    return undefined;
  }, "Access revoked");
}
