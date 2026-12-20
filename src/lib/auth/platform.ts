import "server-only";
import { cache } from "react";
import { ActionError } from "@/lib/actions";
import { canPlatform, type PlatformAccess } from "@/lib/permissions";
import { decidePlatformAccess } from "./platform-decision";
import { go } from "./redirect";
import { getAccessSummary } from "./session";

/** Ensures the current user is active AJIX staff (with MFA when required). */
export const getPlatformAccess = cache(async (): Promise<PlatformAccess> => {
  const decision = decidePlatformAccess(await getAccessSummary());
  switch (decision.kind) {
    case "signed_out":
      return go("/login?next=/admin");
    case "not_staff":
      return go("/unauthorized?reason=platform");
    case "mfa_required":
      return go("/mfa?next=/admin");
    case "allowed":
      return decision.access;
  }
});

export async function requirePlatform(permission?: string) {
  const access = await getPlatformAccess();
  if (permission && !canPlatform(access, permission)) return go("/unauthorized?reason=platform_permission");
  return access;
}

/** Server action counterpart to the page guard. RLS and RPCs re-check permissions. */
export async function requirePlatformAction(permission: string): Promise<PlatformAccess> {
  const decision = decidePlatformAccess(await getAccessSummary());
  if (decision.kind === "mfa_required")
    throw new ActionError("Verify two-factor authentication first.", "mfa_required");
  if (decision.kind !== "allowed") throw new ActionError("Platform access required.", "forbidden");
  if (!canPlatform(decision.access, permission))
    throw new ActionError("You do not have permission to do this.", "forbidden");
  return decision.access;
}
