import { beforeEach, describe, expect, it, vi } from "vitest";
const { rpc } = vi.hoisted(() => ({ rpc: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ rpc }) }));
import { previewRestrictedNewIdentity } from "@/features/platform/restricted-new-identity-action";
const valid = {
  organization: "78fb8f23-5964-4128-b07b-d0f13efa286c",
  subscription: "78fb8f23-5964-4128-b07b-d0f13efa286d",
  version: "78fb8f23-5964-4128-b07b-d0f13efa286e",
  role: "78fb8f23-5964-4128-b07b-d0f13efa286f",
  license: "lite",
  allowTasks: false,
};
const unchanged = {
  disposition: "deferred",
  blocker: "verified_mailbox_enrollment_unavailable",
  accountCreated: false,
  seatReserved: false,
  emailSent: false,
};
beforeEach(() => rpc.mockReset());

describe("restricted new identity deferred preflight", () => {
  it("never accepts addresses or link tokens, and rejects invalid request shape without a database call", async () => {
    expect(await previewRestrictedNewIdentity({ ...valid, email: "candidate@example.test" })).toEqual({
      ...unchanged,
      workspaceCheck: "invalid",
    });
    expect(await previewRestrictedNewIdentity({ ...valid, token: "private" })).toEqual({
      ...unchanged,
      workspaceCheck: "invalid",
    });
    expect(await previewRestrictedNewIdentity({ ...valid, license: "billing", allowTasks: true })).toEqual({
      ...unchanged,
      workspaceCheck: "invalid",
    });
    expect(rpc).not.toHaveBeenCalled();
  });
  it("only runs the existing read-only workspace check and does not claim enrollment even when ready", async () => {
    rpc.mockResolvedValueOnce({ data: { status: "ready", token: "not exposed", reserved: 1 }, error: null });
    expect(await previewRestrictedNewIdentity(valid)).toEqual({ ...unchanged, workspaceCheck: "ready" });
    expect(rpc.mock.calls).toEqual([
      [
        "preview_restricted_link_issue",
        {
          p_org: valid.organization,
          p_subscription: valid.subscription,
          p_version: valid.version,
          p_role: valid.role,
          p_license: valid.license,
          p_allow_status_update: valid.allowTasks,
        },
      ],
    ]);
  });
  it("keeps capacity/runtime/permission/provider failures deferred and suppresses arbitrary output", async () => {
    for (const status of ["launch_disabled", "over_capacity", "not_approved", "unexpected"]) {
      rpc.mockResolvedValueOnce({ data: { status, email: "private data" }, error: null });
      expect(await previewRestrictedNewIdentity(valid)).toEqual({
        ...unchanged,
        workspaceCheck: status === "unexpected" ? "unavailable" : status,
      });
    }
    rpc.mockResolvedValueOnce({ error: { code: "42501", message: "private" }, data: null });
    expect(await previewRestrictedNewIdentity(valid)).toEqual({ ...unchanged, workspaceCheck: "forbidden" });
    rpc.mockResolvedValueOnce({ error: { code: "500", message: "private" }, data: null });
    expect(await previewRestrictedNewIdentity(valid)).toEqual({ ...unchanged, workspaceCheck: "unavailable" });
  });
});
