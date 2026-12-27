"use server";

import { createClient } from "@/lib/supabase/server";
import { restrictedNewIdentityInput, restrictedNewIdentityOutcome } from "./restricted-new-identity-model";

export async function previewRestrictedNewIdentity(raw: unknown) {
  const parsed = restrictedNewIdentityInput.safeParse(raw);
  if (!parsed.success) return { ...restrictedNewIdentityOutcome(null), workspaceCheck: "invalid" as const };
  const p = parsed.data;
  const db = await createClient();
  // Existing AAL2/platform authorization and capacity checks. Never query Auth
  // users or call their providers, and no email, account or invitation code input.
  const { data, error } = await db.rpc("preview_restricted_link_issue", {
    p_org: p.organization,
    p_subscription: p.subscription,
    p_version: p.version,
    p_role: p.role,
    p_license: p.license,
    p_allow_status_update: p.allowTasks,
  });
  return restrictedNewIdentityOutcome(error ? { status: error.code === "42501" ? "forbidden" : "unavailable" } : data);
}
