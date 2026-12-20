"use server";

import { publicEnv } from "@/config/env";
import { fragmentInviteUrl } from "@/features/auth/invite-fragment";
import { requirePlatformAction } from "@/lib/auth/platform";
import { getAccessSummary } from "@/lib/auth/session";
import { canPlatform } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { canManagePendingInvites, inviteTarget } from "./organization-invite-revoke-model";

export async function reissuePendingOrganizationInvite(org: string, invite: string, locale: string) {
  try {
    const access = await requirePlatformAction("organizations.manage");
    if (!canPlatform(access, "organizations.read") || !canManagePendingInvites((await getAccessSummary())?.aal))
      return { state: "denied" } as const;
    if (!inviteTarget.safeParse({ org, invite }).success) return { state: "failed" } as const;
    const base = new URL(publicEnv.NEXT_PUBLIC_APP_URL);
    if (
      base.protocol !== "https:" &&
      !(base.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(base.hostname))
    )
      return { state: "failed" } as const;
    const db = await createClient();
    const { data, error } = await db.rpc("platform_reissue_organization_invite", { p_org: org, p_invite: invite });
    if (error) return { state: "failed" } as const;
    if (data === null) return { state: "stale" } as const;
    const link = typeof data === "string" ? fragmentInviteUrl(base.href, locale, data) : null;
    if (!link) return { state: "failed" } as const;
    return { state: "reissued", link } as const;
  } catch {
    return { state: "failed" } as const;
  }
}
