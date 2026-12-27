import { describe, expect, it } from "vitest";
import { workspaceSeatProgress, workspaceSeatWarning } from "@/features/platform/workspace-seat-summary-model";
describe("Full seat capacity warnings", () => {
  const summary = { active: 6, reserved: 2, limit: 10, available: 2, over_limit: 0, has_subscription: true };
  it("includes effective pending reservations in the existing 80 percent threshold", () => {
    expect(workspaceSeatWarning(summary)).toEqual({ state: "near", over: 0 });
    expect(workspaceSeatWarning({ ...summary, active: 5, available: 3 })).toBeNull();
    expect(workspaceSeatWarning({ ...summary, active: 8, available: 0 })).toEqual({ state: "full", over: 0 });
    expect(workspaceSeatWarning({ ...summary, active: 9, available: 0, over_limit: 1 })).toEqual({
      state: "over",
      over: 1,
    });
  });
  it("does not invent a warning for no plan, no limit, or inconsistent totals", () => {
    expect(workspaceSeatWarning({ ...summary, has_subscription: false })).toBeNull();
    expect(workspaceSeatWarning({ ...summary, limit: null, available: null, over_limit: null })).toBeNull();
    expect(workspaceSeatWarning({ ...summary, available: 7 })).toBeNull();
  });
});

it("shows a truthful capacity meter for effective active and reserved seats", () => {
  const data = { active: 6, reserved: 2, limit: 10, available: 2, over_limit: 0, has_subscription: true };
  expect(workspaceSeatProgress(data)).toMatchObject({ ratio: 0.8, limit: 10, meterValue: 8 });
  expect(workspaceSeatProgress({ ...data, available: 7 })).toBeNull();
  expect(workspaceSeatProgress({ ...data, limit: null, available: null })).toBeNull();
});
