import { expect, test } from "vitest";
import { personalConversionRate, personalFollowupRate } from "@/features/reports/personal-conversion-model";

test("uses the same creation cohort and preserves zero conversion", () => {
  expect(personalConversionRate(4, 1)).toEqual({ kind: "available", rate: 0.25, total: 4, converted: 1 });
  expect(personalConversionRate(4, 0)).toMatchObject({ kind: "available", rate: 0 });
});

test("distinguishes an empty cohort from unavailable, missing and inconsistent counts", () => {
  expect(personalConversionRate(0, 0)).toEqual({ kind: "empty" });
  for (const [total, converted] of [
    [null, 1],
    [10, null],
    [10, undefined],
    [2, 3],
    [1, -1],
    [1.5, 1],
  ] as const) {
    expect(personalConversionRate(total, converted)).toEqual({ kind: "unavailable" });
  }
});

test("follow-up ratio treats no due activities as empty and hidden or missing counts as unavailable", () => {
  expect(personalFollowupRate(4, 3)).toMatchObject({ kind: "available", rate: 0.75 });
  expect(personalFollowupRate(0, 0)).toEqual({ kind: "empty" });
  expect(personalFollowupRate(undefined, undefined)).toEqual({ kind: "unavailable" });
});
