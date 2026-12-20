import type { AccessSummary } from "./session";
import type { PlatformAccess } from "@/lib/permissions";

export type PlatformDecision =
  | { kind: "signed_out" }
  | { kind: "not_staff" }
  | { kind: "mfa_required" }
  | { kind: "allowed"; access: PlatformAccess };

/** Evaluate only a server-derived session summary. This does not replace RPC or RLS checks. */
export function decidePlatformAccess(summary: AccessSummary | null): PlatformDecision {
  if (!summary) return { kind: "signed_out" };
  const staff = summary.platform;
  if (!staff || staff.status !== "active") return { kind: "not_staff" };
  if (staff.mfa_required && summary.aal !== "aal2") return { kind: "mfa_required" };
  return {
    kind: "allowed",
    access: {
      roleKey: staff.role_key,
      roleName: staff.role_name,
      permissions: staff.permissions,
      userId: summary.user_id,
    },
  };
}
