import { describe, expect, it } from "vitest";
import { subscriptionDeadline } from "@/features/platform/subscription-deadlines";

describe("subscription deadline queue", () => {
  const now = new Date("2026-12-27T10:00:00.000Z");
  it("uses the deadline corresponding to each actionable state", () => {
    const q = subscriptionDeadline("7", now)?.filter;
    expect(q).toBe(
      [
        "and(status.eq.active,current_period_end.gte.2026-12-27T10:00:00.000Z,current_period_end.lt.2027-01-03T10:00:00.000Z)",
        "and(status.eq.trialing,trial_ends_at.gte.2026-12-27T10:00:00.000Z,trial_ends_at.lt.2027-01-03T10:00:00.000Z)",
        "and(status.eq.grace,grace_ends_at.gte.2026-12-27T10:00:00.000Z,grace_ends_at.lt.2027-01-03T10:00:00.000Z)",
      ].join(","),
    );
  });
  it("uses an exclusive cutoff for dates that have already passed", () => {
    const q = subscriptionDeadline("past", now)?.filter;
    expect(q?.match(/\.lt\./g)).toHaveLength(3);
    expect(q).not.toContain(".gte.");
  });
  it("does not pass arbitrary input to the query", () => {
    expect(subscriptionDeadline("and(status.neq.active)", now)).toBeNull();
    expect(subscriptionDeadline(undefined, now)).toBeNull();
  });
});
