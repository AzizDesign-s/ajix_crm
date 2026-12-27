"use server";

import { z } from "zod";
import { ActionError, parseInput, runAction, unwrap } from "@/lib/actions";
import { getWorkspace } from "@/lib/auth/workspace";
import { canWrite } from "@/lib/permissions";
import { rateLimit } from "@/lib/security/rate-limit";
import { createClient } from "@/lib/supabase/server";
import { inviteSchema } from "@/lib/validation/schemas";
import { sendInvitationEmail } from "./invite-email";

export async function inviteMember(input: unknown) {
  return runAction(async () => {
    const ctx = await getWorkspace();
    if (!canWrite(ctx, "team.manage"))
      throw new ActionError("You do not have permission to invite users.", "forbidden");
    if (!(await rateLimit(`invite-send:${ctx.organization.id}`, 50, 3600)))
      throw new ActionError("Too many invitations. Try again later.", "rate_limited");
    const data = parseInput(inviteSchema, input);
    const limit = ctx.subscription?.user_limit;
    if (limit && (ctx.subscription?.seats_used ?? 0) >= limit)
      throw new ActionError(
        `All ${limit} seats are in use. Upgrade the subscription or deactivate a user first.`,
        "seats",
      );
    const supabase = await createClient();
    const token = unwrap(
      await supabase.rpc("create_org_invitation", {
        p_org: ctx.organization.id,
        p_email: data.email,
        p_role_id: data.role_id,
        p_team_id: data.team_id ?? null,
        p_full_name: data.full_name ?? null,
      }),
      "createInvitation",
    ) as string;
    return sendInvitationEmail(token, data.email, ctx.organization.name, data.full_name);
  }, "Invitation created");
}

const resentInvitation = z.object({
  token: z.string().min(1),
  email: z.string().min(1),
  full_name: z.string().nullable(),
});

/** Replaces a pending or lapsed invitation code. Recipient, role and team are read from the stored invitation. */
export async function resendInvitation(id: string) {
  return runAction(async () => {
    const ctx = await getWorkspace();
    if (!canWrite(ctx, "team.manage"))
      throw new ActionError("You do not have permission to invite users.", "forbidden");
    const invitation = z.string().uuid().parse(id);
    if (!(await rateLimit(`invite-send:${ctx.organization.id}`, 50, 3600)))
      throw new ActionError("Too many invitations. Try again later.", "rate_limited");
    const supabase = await createClient();
    const data = unwrap(
      await supabase.rpc("workspace_resend_invitation", { p_org: ctx.organization.id, p_invite: invitation }),
      "resendInvitation",
    );
    if (data === null) throw new ActionError("This invitation is no longer pending. Refresh the list.", "conflict");
    const resent = resentInvitation.parse(data);
    return sendInvitationEmail(resent.token, resent.email, ctx.organization.name, resent.full_name);
  }, "Invitation resent");
}

export async function revokeInvitation(id: string) {
  return runAction(async () => {
    const supabase = await createClient();
    const { data } = await supabase
      .from("invitations")
      .update({ status: "revoked" })
      .eq("id", z.string().uuid().parse(id))
      .eq("status", "pending")
      .select("id");
    if (!data?.length) throw new ActionError("Invitation could not be revoked.", "forbidden");
    return undefined;
  }, "Invitation revoked");
}

const memberPatch = z.object({
  role_id: z.string().uuid().optional(),
  team_id: z.string().uuid().nullable().optional(),
  department_id: z.string().uuid().nullable().optional(),
  status: z.enum(["active", "deactivated"]).optional(),
  job_title: z.string().max(120).nullable().optional(),
});

export async function updateMember(membershipId: string, patch: unknown) {
  return runAction(async () => {
    const data = parseInput(memberPatch, patch);
    const supabase = await createClient();
    unwrap(
      await supabase.rpc("update_membership", { p_membership_id: z.string().uuid().parse(membershipId), p: data }),
      "updateMember",
    );
    return undefined;
  }, "Member updated");
}

export async function reassignRecords(fromUser: string, toUser: string, entities: string[]) {
  return runAction(async () => {
    const ctx = await getWorkspace();
    const supabase = await createClient();
    return unwrap(
      await supabase.rpc("reassign_records", {
        p_org: ctx.organization.id,
        p_from: z.string().uuid().parse(fromUser),
        p_to: z.string().uuid().parse(toUser),
        p_entities: z
          .array(z.enum(["leads", "contacts", "companies", "deals", "activities"]))
          .min(1)
          .parse(entities),
      }),
      "reassign",
    ) as Record<string, number>;
  }, "Records reassigned");
}

export async function createDepartment(name: string) {
  return runAction(async () => {
    const ctx = await getWorkspace();
    const supabase = await createClient();
    unwrap(
      await supabase
        .from("departments")
        .insert({ organization_id: ctx.organization.id, name: z.string().trim().min(1).max(80).parse(name) }),
      "createDepartment",
    );
    return undefined;
  }, "Department created");
}
