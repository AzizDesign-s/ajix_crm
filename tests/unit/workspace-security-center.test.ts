import { describe, expect, it } from "vitest";
import {
  currentSessionAssurance,
  workspaceSecurityAccess,
  workspaceSupportCounts,
} from "@/features/settings/workspace-security-center-model";
import type { WorkspaceContext } from "@/lib/permissions";

const ctx = {
  accessLevel: "write",
  role: { is_superuser: false },
  modules: ["settings"],
  permissions: { "settings.manage": "all" },
} as unknown as WorkspaceContext;
describe("workspace security center", () => {
  it("keeps support and audit independently permission-gated", () => {
    expect(workspaceSecurityAccess(ctx)).toEqual({ support: true, canChangeSupport: true, audit: false });
    expect(workspaceSecurityAccess({ ...ctx, accessLevel: "read" })).toEqual({
      support: true,
      canChangeSupport: false,
      audit: false,
    });
    expect(workspaceSecurityAccess({ ...ctx, permissions: { "audit.read": "all" } })).toEqual({
      support: false,
      canChangeSupport: false,
      audit: true,
    });
  });
  it("does not infer MFA assurance or turn failures into zero grants", () => {
    expect([currentSessionAssurance("aal2"), currentSessionAssurance("aal1"), currentSessionAssurance(null)]).toEqual([
      "aal2",
      "aal1",
      "unknown",
    ]);
    expect(workspaceSupportCounts({ count: 0, error: null }, { count: 0, error: null })).toEqual({
      active: 0,
      pending: 0,
    });
    expect(workspaceSupportCounts({ count: 0, error: new Error("unknown") }, { count: 2, error: null })).toBeNull();
  });
});
