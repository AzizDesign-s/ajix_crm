import { expect, it } from "vitest";
import { dashboardSecurityAccess, dashboardSecurityAlerts } from "@/features/dashboard/workspace-security-alerts-model";
import type { WorkspaceContext } from "@/lib/permissions";
const employee = {
  role: { is_superuser: false },
  modules: ["dashboard", "settings", "team"],
  accessLevel: "write",
  permissions: { "dashboard.read": "own" },
  fieldPermissions: [],
} as unknown as WorkspaceContext;
it("does not expose organization counts to dashboard-only employees or denied contexts", () => {
  const access = dashboardSecurityAccess(employee);
  expect(access).toEqual({ dashboard: true, support: false, mfa: false });
  const mfa = { kind: "summary", total: 5, verified: 2, without_verified: 3 };
  expect(dashboardSecurityAlerts(access, "aal1", 4, mfa)).toEqual({
    session: "aal1",
    supportCount: null,
    mfaCount: null,
    unavailable: false,
    clear: false,
  });
  expect(dashboardSecurityAlerts({ ...access, dashboard: false }, "aal1", 4, mfa)).toBeNull();
});
it("shows only valid current authorized counts and never presents unavailable checks as clear", () => {
  const access = { dashboard: true, support: true, mfa: true };
  expect(
    dashboardSecurityAlerts(access, "aal2", 2, { kind: "summary", total: 5, verified: 2, without_verified: 3 }),
  ).toMatchObject({ supportCount: 2, mfaCount: 3, clear: false, unavailable: false });
  expect(
    dashboardSecurityAlerts(access, "aal2", 0, { kind: "summary", total: 5, verified: 5, without_verified: 0 }),
  ).toMatchObject({ clear: true, unavailable: false });
  expect(
    dashboardSecurityAlerts(access, "aal2", null, { kind: "summary", total: 5, verified: 2, without_verified: 1 }),
  ).toMatchObject({ clear: false, unavailable: true, supportCount: null, mfaCount: null });
});
