import { expect, test } from "vitest";
import {
  restrictedSeatSummary,
  restrictedSeatWarning,
} from "@/features/platform/workspace-restricted-seat-summary-model";
const lite = {
  license: "lite" as const,
  approved: 5,
  active: 3,
  reserved: 1,
  available: 1,
  over_limit: 0,
  armed: true,
};
const billing = {
  license: "billing" as const,
  approved: null,
  active: 0,
  reserved: null,
  available: null,
  over_limit: null,
  armed: false,
};
test("validates exact class quantities and warns only from current enabled capacity", () => {
  const data = restrictedSeatSummary({
    runtime_enabled: true,
    eligible_subscription: true,
    expiry: null,
    pools: [lite, billing],
  });
  expect(data).not.toBeNull();
  expect(restrictedSeatWarning(lite, true)).toEqual({ state: "near", over: 0 });
  expect(restrictedSeatWarning({ ...lite, active: 4, available: 0 }, true)).toEqual({ state: "full", over: 0 });
  expect(restrictedSeatWarning({ ...lite, active: 6, available: null, over_limit: 2 }, false)).toEqual({
    state: "over",
    over: 2,
  });
  expect(restrictedSeatWarning({ ...lite, available: null }, false)).toBeNull();
});
test("no approval is distinct from zero and unarmed/off capacity is never usable", () => {
  expect(
    restrictedSeatSummary({
      runtime_enabled: false,
      eligible_subscription: true,
      expiry: null,
      pools: [{ ...lite, available: null, armed: false }, billing],
    }),
  ).not.toBeNull();
  expect(
    restrictedSeatSummary({
      runtime_enabled: false,
      eligible_subscription: true,
      expiry: null,
      pools: [lite, billing],
    }),
  ).toBeNull();
  expect(
    restrictedSeatSummary({
      runtime_enabled: true,
      eligible_subscription: true,
      expiry: null,
      pools: [lite, { ...lite }],
    }),
  ).toBeNull();
});
