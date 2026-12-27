import { expect, it } from "vitest";
import { campaignQualificationRate } from "@/features/marketing/campaign-quality-model";
it("uses only actual valid visible and qualified lead counts", () => {
  expect(campaignQualificationRate(4, 1)).toEqual({ status: "value", fraction: 0.25 });
  expect(campaignQualificationRate(4, 0)).toEqual({ status: "value", fraction: 0 });
  expect(campaignQualificationRate(0, 0)).toEqual({ status: "empty" });
  for (const [total, qualified] of [
    [null, 2],
    [2, null],
    [0, 1],
    [2, 3],
    [-1, 0],
    [2.5, 1],
  ] as const)
    expect(campaignQualificationRate(total, qualified)).toEqual({ status: "unavailable" });
});
