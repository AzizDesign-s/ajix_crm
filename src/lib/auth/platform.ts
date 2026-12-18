import "server-only";
import { cache } from "react";
import { ActionError } from "@/lib/actions";
import { canPlatform, type PlatformAccess } from "@/lib/permissions";
import { go } from "./redirect";
import { getAccessSummary } from "./session";

/** Ensures the current user is active AJIX staff (with MFA when required). */
export const getPlatformAccess = cache(async (): Promise<PlatformAccess> => {
  const summary = await getAccessSummary();
  if (!summary) return go("/login?next=/admin");
  const platform = summary.platform;
  if (!platform || platform.status !== "active") return go("/unauthorized?reason=platform");
  if (platform.mfa_required && summary.aal !== "aal2") return go("/mfa?next=/admin");
  return {
    roleKey: platform.role_key,
    roleName: platform.role_name,
    permissions: platform.permissions,
    userId: summary.user_id,
  };
});

export async function requirePlatform(permission?: string) {
  const access = await getPlatformAccess();
  if (permission && !canPlatform(access, permission)) return go("/unauthorized?reason=platform_permission");
  return access;
}

/** For server actions: throws an ActionError instead of redirecting. RLS/RPCs re-check everything. */
export async function requirePlatformAction(permission: string): Promise<PlatformAccess> {
  const summary = await getAccessSummary();
  const platform = summary?.platform;
  if (!summary || !platform || platform.status !== "active")
    throw new ActionError("Platform access required.", "forbidden");
  if (platform.mfa_required && summary.aal !== "aal2")
    throw new ActionError("Verify two-factor authentication first.", "mfa_required");
  const access = {
    roleKey: platform.role_key,
    roleName: platform.role_name,
    permissions: platform.permissions,
    userId: summary.user_id,
  };
  if (!canPlatform(access, permission)) throw new ActionError("You do not have permission to do this.", "forbidden");
  return access;
}
