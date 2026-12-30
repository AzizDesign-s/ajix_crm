"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requirePlatformAction } from "@/lib/auth/platform";
import { getAccessSummary } from "@/lib/auth/session";
import { ActionError, runAction, unwrap } from "@/lib/actions";
import { createClient } from "@/lib/supabase/server";
import { emailInvite } from "./invite-email";

const inviteId = z.uuid();
const reissued = z.object({ token: z.string().min(1), email: z.string(), full_name: z.string().nullable() }).nullable();

async function requireStaffManager() {
  await requirePlatformAction("platform_users.manage");
  if ((await getAccessSummary())?.aal !== "aal2")
    throw new ActionError("Verify two-step sign-in first.", "mfa_required");
}
const goneMessage = "This invitation is no longer pending. Refresh the page.";

export async function cancelStaffInvite(invite: string) {
  return runAction(async () => {
    await requireStaffManager();
    const db = await createClient();
    const done = unwrap(
      await db.rpc("platform_revoke_staff_invite", { p_invite: inviteId.parse(invite) }),
      "staffInviteRevoke",
    );
    if (done !== true) throw new ActionError(goneMessage, "conflict");
    revalidatePath("/[locale]/admin/settings", "page");
    return undefined;
  }, "Invitation cancelled");
}

export async function resendStaffInvite(invite: string) {
  return runAction(async () => {
    await requireStaffManager();
    const db = await createClient();
    const row = reissued.parse(
      unwrap(await db.rpc("platform_reissue_staff_invite", { p_invite: inviteId.parse(invite) }), "staffInviteReissue"),
    );
    if (!row) throw new ActionError(goneMessage, "conflict");
    const sent = await emailInvite(row.token, row.email, "the AJIX platform team", row.full_name);
    return { inviteLink: sent.link, emailed: sent.emailed };
  }, "Invitation renewed");
}
