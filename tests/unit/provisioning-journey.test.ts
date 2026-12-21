import { describe, expect, it, vi } from "vitest";
import { handoverBlockers } from "@/features/platform/organization-onboarding-model";
import { deliverProvisioningInvite, provisioningDelivery } from "@/features/platform/provisioning-delivery";
describe("provisioning invitation modes", () => {
  it("does not call the email provider in link-only mode", async () => {
    const send = vi.fn(async () => "sent" as const);
    expect(await deliverProvisioningInvite("link", send)).toBe("link");
    expect(send).not.toHaveBeenCalled();
  });
  it("rejects missing/unknown modes and reports provider outcomes", async () => {
    expect(provisioningDelivery.safeParse(undefined).success).toBe(false);
    expect(provisioningDelivery.safeParse("unexpected").success).toBe(false);
    expect(await deliverProvisioningInvite("email", async () => "sent")).toBe("sent");
    expect(await deliverProvisioningInvite("email", async () => "not_configured")).toBe("not_configured");
    expect(
      await deliverProvisioningInvite("email", async () => {
        throw Error("provider");
      }),
    ).toBe("failed");
  });
});
describe("handover blockers", () => {
  const now = Date.parse("2026-12-21T00:00:00Z");
  const eligible = {
    status: "active",
    trial_ends_at: null,
    current_period_start: null,
    current_period_end: "2027-01-01T00:00:00Z",
  };
  it("shows every verified blocker without treating missing data as negative", () => {
    expect(handoverBlockers({ status: "inactive", activeOwners: 0, subscription: null, openTasks: 2, now })).toEqual([
      "workspace",
      "owner",
      "subscription",
      "tasks",
    ]);
    expect(handoverBlockers({ status: "active", openTasks: 0, now })).toEqual([]);
  });
  it("handles current, expired, future-start and trial subscriptions", () => {
    const args = { status: "active", activeOwners: 1, openTasks: 0, now };
    expect(handoverBlockers({ ...args, subscription: eligible })).toEqual([]);
    expect(
      handoverBlockers({ ...args, subscription: { ...eligible, current_period_end: "2026-12-21T00:00:00Z" } }),
    ).toEqual(["subscription"]);
    expect(
      handoverBlockers({ ...args, subscription: { ...eligible, current_period_start: "2026-12-22T00:00:00Z" } }),
    ).toEqual(["subscription"]);
    expect(
      handoverBlockers({
        ...args,
        subscription: { ...eligible, status: "trialing", trial_ends_at: "2026-12-22T00:00:00Z" },
      }),
    ).toEqual([]);
  });
});
