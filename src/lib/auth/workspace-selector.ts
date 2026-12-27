import { canPlatform } from "@/lib/permissions";
import { decidePlatformAccess } from "./platform-decision";
import type { AccessSummary, OrgSummary } from "./session";

export type WorkspaceChoice = { id: string; name: string; role: string; access: "read" | "write" };

export function workspaceChoices(organizations: readonly OrgSummary[]): WorkspaceChoice[] {
  return organizations.flatMap(({ id, name, role_name, membership_status, access_level }) =>
    membership_status === "active" && (access_level === "read" || access_level === "write")
      ? [{ id, name, role: role_name, access: access_level }]
      : [],
  );
}

export function workspacePlatformDestination(summary: AccessSummary | null) {
  const decision = decidePlatformAccess(summary);
  if (decision.kind === "allowed" && canPlatform(decision.access, "dashboard.read")) return "/admin";
  if (decision.kind === "mfa_required" && summary?.platform && canPlatform(summary.platform, "dashboard.read")) {
    return "/mfa?next=%2Fadmin";
  }
  return undefined;
}
