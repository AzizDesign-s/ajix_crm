"use server";

import { z } from "zod";
import { ActionError, parseInput, runAction, unwrap } from "@/lib/actions";
import { requirePlatformAction } from "@/lib/auth/platform";
import { getWorkspace } from "@/lib/auth/workspace";
import { createClient } from "@/lib/supabase/server";
import { supportAccessRequestSchema, supportTicketSchema } from "@/lib/validation/schemas";
import { replySchema, supportTicketPatchSchema, ticketStatusFields, type SupportStatus } from "./desk-model";

import { parseResponseTarget } from "./response-policy";

const uuid = z.string().uuid();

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

export async function replyToTicket(ticketId: string, body: string, internal = false, workspaceOrg?: string) {
  return runAction(
    async () => {
      const input = parseInput(replySchema, { ticketId, body, internal });
      if (internal) await requirePlatformAction("support.manage");
      if (
        workspaceOrg &&
        (internal || !uuid.safeParse(workspaceOrg).success || (await getWorkspace()).organization.id !== workspaceOrg)
      )
        throw new ActionError("Ticket unavailable.", "forbidden");
      const supabase = await createClient();
      unwrap(
        workspaceOrg
          ? await supabase.rpc("reply_workspace_support_ticket", {
              p_org: workspaceOrg,
              p_ticket: input.ticketId,
              p_body: input.body,
            })
          : await supabase.rpc("reply_support_ticket", {
              p_ticket: input.ticketId,
              p_body: input.body,
              p_internal: input.internal,
            }),
        "replyTicket",
      );
    },
    internal ? "Internal note saved" : "Reply sent",
  );
}

export async function updateTicket(
  ticketId: string,
  patch: { status?: string; assigned_to?: string | null; priority?: string; resolution?: string | null },
) {
  return runAction(async () => {
    await requirePlatformAction("support.manage");
    const id = uuid.parse(ticketId);
    const data = parseInput(supportTicketPatchSchema, patch);
    const supabase = await createClient();
    const current = unwrap(
      await supabase
        .from("support_tickets")
        .select("status, resolved_at, assigned_to, updated_at")
        .eq("id", id)
        .single(),
      "readTicket",
    );
    if (data.assigned_to && data.assigned_to !== current.assigned_to) {
      const assignee = unwrap(
        await supabase
          .from("platform_users")
          .select("user_id")
          .eq("status", "active")
          .eq("user_id", data.assigned_to)
          .maybeSingle(),
        "checkTicketAssignee",
      );
      if (!assignee) throw new ActionError("Assign the ticket to an active staff member.", "invalid_input");
    }
    const resolution = data.resolution === undefined ? {} : { resolution: data.resolution || null };
    const updated = unwrap(
      await supabase
        .from("support_tickets")
        .update({
          ...data,
          ...resolution,
          ...ticketStatusFields(
            data.status,
            current.status as SupportStatus,
            current.resolved_at,
            new Date().toISOString(),
          ),
        })
        .eq("id", id)
        .eq("updated_at", current.updated_at)
        .select("id")
        .maybeSingle(),
      "updateTicket",
    );
    if (!updated) throw new ActionError("This ticket changed. Refresh it before saving again.", "conflict");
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
        p_modules: [...new Set(data.modules)],
        p_hours: data.duration_hours,
      }),
      "requestAccess",
    );
  }, "Access requested — the customer administrator must approve it");
}

export async function revokeAccessGrant(grantId: string) {
  return runAction(async () => {
    const supabase = await createClient();
    unwrap(await supabase.rpc("revoke_support_access", { p_grant_id: uuid.parse(grantId) }), "revokeGrant");
  }, "Access revoked");
}

export async function setSupportResponseTarget(input: string) {
  return runAction(async () => {
    await requirePlatformAction("support.read");
    await requirePlatformAction("support.manage");
    const target = parseResponseTarget(z.string().max(12).parse(input));
    if (target === undefined) throw new ActionError("Invalid response target.", "invalid");
    const supabase = await createClient();
    unwrap(await supabase.rpc("support_response_policy_set", { p_minutes: target }), "supportResponsePolicy");
  }, "Support response target saved");
}
