import { can, canWrite, scopeOf, type WorkspaceContext } from "@/lib/permissions";
import { currentSessionAssurance } from "@/features/settings/workspace-security-center-model";
import { employeeMfaReview } from "@/features/team/workspace-employee-mfa-review-model";
export function dashboardSecurityAccess(ctx: WorkspaceContext) {
  const dashboard = can(ctx, "dashboard.read");
  return {
    dashboard,
    support: dashboard && can(ctx, "settings.manage"),
    mfa:
      dashboard &&
      ctx.role.is_superuser &&
      can(ctx, "team.read") &&
      canWrite(ctx, "team.manage") &&
      scopeOf(ctx, "team.manage") === "all",
  };
}
export function dashboardSecurityAlerts(
  access: ReturnType<typeof dashboardSecurityAccess>,
  assurance: unknown,
  support: unknown,
  mfa: unknown,
) {
  if (!access.dashboard) return null;
  const session = currentSessionAssurance(assurance);
  const supportCount =
    access.support && typeof support === "number" && Number.isSafeInteger(support) && support >= 0 ? support : null;
  const enrollment = access.mfa ? employeeMfaReview(mfa, "summary") : null;
  const mfaCount = enrollment?.kind === "summary" ? enrollment.without_verified : null;
  return {
    session,
    supportCount,
    mfaCount,
    unavailable: (access.support && supportCount === null) || (access.mfa && mfaCount === null),
    clear: session === "aal2" && (!access.support || supportCount === 0) && (!access.mfa || mfaCount === 0),
  };
}
