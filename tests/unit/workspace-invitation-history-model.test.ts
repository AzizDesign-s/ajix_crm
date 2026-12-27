import { describe, expect, it } from "vitest";
import { invitationHistory } from "@/features/team/workspace-invitation-history-model";

const row = {
  id: "12345678-1234-4234-8234-123456789abc",
  email: "fictional@example.test",
  status: "pending",
  expires_at: "2026-12-26T08:00:00+00:00",
  created_at: "2026-12-25T08:00:00+00:00",
  role_id: "87654321-4321-4321-8321-cba987654321",
};
describe("workspace invitation history", () => {
  const now = new Date("2026-12-26T08:00:00Z");
  it("recognizes an expired pending invitation without mutating recorded status", () => {
    expect(invitationHistory([row], now)?.[0]).toMatchObject({ status: "pending", displayStatus: "expired" });
    expect(invitationHistory([{ ...row, expires_at: "2026-12-26T08:00:01Z" }], now)?.[0]?.displayStatus).toBe(
      "pending",
    );
  });
  it("preserves recorded terminal statuses irrespective of the expiry", () => {
    expect(
      invitationHistory(
        ["accepted", "revoked", "expired"].map((status) => ({ ...row, status })),
        now,
      )?.map((item) => item.displayStatus),
    ).toEqual(["accepted", "revoked", "expired"]);
  });
  it("distinguishes unavailable, empty and over-limit results", () => {
    expect(invitationHistory([], now)).toEqual([]);
    expect(invitationHistory(null, now)).toBeNull();
    expect(invitationHistory([{ ...row, status: "unknown" }], now)).toBeNull();
    expect(invitationHistory(Array(26).fill(row), now)).toBeNull();
  });
});
