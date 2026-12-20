import { describe, expect, it } from "vitest";
import {
  canManagePendingInvites,
  inviteTarget,
  pendingInviteList,
} from "@/features/platform/organization-invite-revoke-model";

describe("organization invitation confirmation contract", () => {
  it("requires verified AAL2 and UUID targets", () => {
    expect(canManagePendingInvites("aal1")).toBe(false);
    expect(canManagePendingInvites("aal2")).toBe(true);
    expect(inviteTarget.safeParse({ org: "bad-id", invite: "bad-id" }).success).toBe(false);
  });
  it("only passes non-identifying invitation fields through the client projection", () => {
    const row = {
      invite_id: "11111111-1111-4111-8111-111111111111",
      role_name: "Workspace admin",
      recipient_hint: "t***@e***",
      created_at: "2026-12-18T02:00:00+00:00",
      expires_at: "2026-12-21T02:00:00+00:00",
    };
    expect(pendingInviteList.parse([{ ...row, email: "test@example.test", token: "hidden" }])).toEqual([row]);
  });
});
