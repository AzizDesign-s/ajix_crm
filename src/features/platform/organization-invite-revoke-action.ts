"use server";

import { revalidatePath } from "next/cache";
import { requirePlatformAction } from "@/lib/auth/platform";
import { getAccessSummary } from "@/lib/auth/session";
import { canPlatform } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { canManagePendingInvites, inviteTarget } from "./organization-invite-revoke-model";

export async function revokePendingOrganizationInvite(org: string, invite: string) {
  try {
    const access = await requirePlatformAction("organizations.manage");
    if (!canPlatform(access, "organizations.read") || !canManagePendingInvites((await getAccessSummary())?.aal))
      return "denied";
    if (!inviteTarget.safeParse({ org, invite }).success) return "failed";
    const db = await createClient();
    const { data, error } = await db.rpc("platform_revoke_organization_invite", { p_org: org, p_invite: invite });
    if (error) return "failed";
    if (data !== true) return "stale";
    revalidatePath("/[locale]/admin/organizations/[id]", "page");
    return "revoked";
  } catch {
    return "failed";
  }
}
