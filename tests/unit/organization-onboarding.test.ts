import { describe, expect, it } from "vitest";
import {
  inviteReadiness,
  onboardingHandover,
  organizationOnboardingSnapshot,
  subscriptionReadiness,
} from "@/features/platform/organization-onboarding-model";

describe("organization onboarding signals", () => {
  it("distinguishes unavailable fields from legitimately empty counts", () => {
    const unavailable = { modules: null, activeOwners: null, invites: null };
    expect(organizationOnboardingSnapshot.parse(unavailable)).toEqual(unavailable);
    const empty = { pending: 0, accepted: 0, expired: 0, revoked: 0 };
    expect(inviteReadiness(null)).toBe("unavailable");
    expect(inviteReadiness(empty)).toBe("empty");
    expect(inviteReadiness({ ...empty, expired: 1, revoked: 1 })).toBe("inactive");
  });

  it("shows an outstanding invitation without counting it as an active owner", () => {
    const snapshot = organizationOnboardingSnapshot.parse({
      modules: { system: 4, additional: 0 },
      activeOwners: 0,
      invites: { pending: 1, accepted: 1, expired: 0, revoked: 0 },
    });
    expect(inviteReadiness(snapshot.invites)).toBe("pending");
    expect(snapshot.activeOwners).toBe(0);
    expect(inviteReadiness({ pending: 0, accepted: 1, expired: 0, revoked: 0 })).toBe("accepted");
  });

  it("does not mistake a pending invitation or unknown fields for a completed handover", () => {
    const snapshot = {
      modules: { system: 4, additional: 0 },
      activeOwners: 0,
      invites: { pending: 1, accepted: 0, expired: 0, revoked: 0 },
    };
    const plan = { status: "active", trial_ends_at: null };
    expect(onboardingHandover("active", plan, snapshot)).toEqual({ state: "actionNeeded", tasks: ["awaitOwner"] });
    expect(onboardingHandover("active", undefined, { ...snapshot, activeOwners: 1 }).state).toBe("handoverUnknown");
    expect(onboardingHandover("active", plan, { ...snapshot, activeOwners: 1 }).state).toBe("handoverReady");
    expect(onboardingHandover("offboarding", plan, snapshot).tasks).toEqual(["reviewWorkspace"]);
    expect(subscriptionReadiness({ status: "trialing", trial_ends_at: "invalid" })).toBe("blocked");
  });
  it("distinguishes current active and trial subscriptions from non-ready statuses", () => {
    const now = Date.parse("2026-12-18T00:00:00Z");
    expect(subscriptionReadiness(undefined, now)).toBe("empty");
    expect(subscriptionReadiness({ status: "active", trial_ends_at: null }, now)).toBe("ready");
    expect(subscriptionReadiness({ status: "trialing", trial_ends_at: "2026-12-19T00:00:00Z" }, now)).toBe("ready");
    expect(subscriptionReadiness({ status: "trialing", trial_ends_at: "2026-12-18T00:00:00Z" }, now)).toBe(
      "trialEnded",
    );
    expect(subscriptionReadiness({ status: "grace", trial_ends_at: null }, now)).toBe("blocked");
  });
});
