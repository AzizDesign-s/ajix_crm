import { beforeEach, describe, expect, it, vi } from "vitest";
const { rpc, getWorkspace, canWrite, scopeOf } = vi.hoisted(() => ({
  rpc: vi.fn(),
  getWorkspace: vi.fn(),
  canWrite: vi.fn(),
  scopeOf: vi.fn(),
}));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ rpc }) }));
vi.mock("@/lib/auth/workspace", () => ({ getWorkspace }));
vi.mock("@/lib/permissions", () => ({ canWrite, scopeOf }));
import {
  checkRestrictedLinkIssue,
  issueRestrictedMemberLink,
  revokeRestrictedMemberLink,
} from "@/features/platform/restricted-link-management-actions";
import {
  workspaceRestrictedLinkManagement,
  restrictedLinkCopy,
} from "@/features/platform/restricted-link-management-model";
const valid = {
  organization: "78fb8f23-5964-4128-b07b-d0f13efa286c",
  subscription: "78fb8f23-5964-4128-b07b-d0f13efa286d",
  version: "78fb8f23-5964-4128-b07b-d0f13efa286e",
  role: "78fb8f23-5964-4128-b07b-d0f13efa286f",
  license: "lite",
  allowTasks: true,
};
beforeEach(() => {
  rpc.mockReset();
  getWorkspace.mockReset();
  canWrite.mockReturnValue(true);
  scopeOf.mockReturnValue("all");
  getWorkspace.mockResolvedValue({ organization: { id: valid.organization }, role: { is_superuser: true } });
});
describe("shared restricted invite editor authority adapters", () => {
  it("routes customer action only through current workspace RPC, never platform or email", async () => {
    rpc.mockResolvedValueOnce({
      data: { status: "ready", approval: "2026-12-23T05:00:00Z", capacity: 1, active: 0, reserved: 0, token: "secret" },
      error: null,
    });
    expect(await checkRestrictedLinkIssue({ ...valid, email: "not-sent@example.test" }, "workspace")).toEqual({
      status: "ready",
      approval: "2026-12-23T05:00:00Z",
      capacity: 1,
      active: 0,
      reserved: 0,
    });
    expect(rpc).toHaveBeenCalledWith("workspace_preview_restricted_link_issue", {
      p_org: valid.organization,
      p_subscription: valid.subscription,
      p_version: valid.version,
      p_role: valid.role,
      p_license: "lite",
      p_allow_status_update: true,
    });
    rpc.mockResolvedValueOnce({
      data: { status: "issued", token: "rl_" + "a".repeat(64), expires_at: "2026-12-25T05:00:00Z" },
      error: null,
    });
    const body = { ...valid, approval: "2026-12-23T05:00:00Z", email: "synthetic@example.test", confirmed: true };
    expect(await issueRestrictedMemberLink(body, "workspace")).toMatchObject({
      status: "issued",
      token: "rl_" + "a".repeat(64),
    });
    expect(rpc.mock.calls[1]?.[0]).toBe("workspace_issue_restricted_license_link");
    rpc.mockResolvedValueOnce({ data: "revoked", error: null });
    expect(
      await revokeRestrictedMemberLink(
        { organization: valid.organization, id: valid.role, confirmed: true },
        "workspace",
      ),
    ).toBe("revoked");
    expect(rpc.mock.calls[2]?.[0]).toBe("workspace_revoke_restricted_license_link");
    rpc.mockResolvedValueOnce({ data: { status: "launch_disabled" }, error: null });
    expect(await checkRestrictedLinkIssue(valid)).toEqual({ status: "launch_disabled" });
    expect(rpc.mock.calls[3]?.[0]).toBe("preview_restricted_link_issue");
  });
  it("fails closed for a forged or limited workspace without calling the database", async () => {
    expect(await checkRestrictedLinkIssue({ ...valid, organization: valid.role }, "workspace")).toEqual({
      status: "forbidden",
    });
    getWorkspace.mockResolvedValue({ organization: { id: valid.organization }, role: { is_superuser: false } });
    expect(
      await issueRestrictedMemberLink(
        { ...valid, approval: "2026-12-23T05:00:00Z", email: "synthetic@example.test", confirmed: true },
        "workspace",
      ),
    ).toEqual({ status: "forbidden" });
    expect(
      await revokeRestrictedMemberLink(
        { organization: valid.organization, id: valid.role, confirmed: true },
        "workspace",
      ),
    ).toBe("forbidden");
    expect(rpc).not.toHaveBeenCalled();
  });
  it("parses only masked tenant metadata and presents class-specific localized copy", () => {
    const parsed = workspaceRestrictedLinkManagement.parse({
      subscription: valid.subscription,
      runtimeEnabled: false,
      version: valid.version,
      roles: [],
      links: [
        {
          id: valid.role,
          license_key: "billing",
          role_name: "Employee",
          recipient_hint: "a***@***",
          state: "stale",
          created_at: "2026-12-23T05:00:00Z",
          expires_at: "2026-12-25T05:00:00Z",
          token_hash: "DO NOT SHOW",
          email: "secret@example.test",
        },
      ],
    });
    expect(JSON.stringify(parsed)).not.toContain("secret");
    expect(JSON.stringify(parsed)).not.toContain("DO NOT SHOW");
    expect(restrictedLinkCopy("en", "workspace").title).toBe("Lite / Billing-only invitations");
    expect(restrictedLinkCopy("en", "workspace").issues.forbidden).toContain("workspace administrator");
    expect(restrictedLinkCopy("en").issues.forbidden).toContain("platform");
  });
});
