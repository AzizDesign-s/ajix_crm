import { expect, it } from "vitest";
import { branchHours, branchHoursInput } from "@/features/branches/workspace-branch-hours-model";
const id = "da736039-85d6-4e55-b1b9-c0380460afc5",
  expected = "2026-12-26T07:00:00Z";
it("validates same-day schedule with unique weekdays and distinct inheritance", () => {
  expect(branchHours.parse({ days: [0, 5], start: "08:30", end: "17:45" })).toMatchObject({ days: [0, 5] });
  for (const days of [[], [0, 0], [7]])
    expect(branchHours.safeParse({ days, start: "09:00", end: "18:00" }).success).toBe(false);
  expect(branchHours.safeParse({ days: [1], start: "20:00", end: "01:00" }).success).toBe(false);
  expect(branchHoursInput.safeParse({ operation: "inherit", id, expected }).success).toBe(true);
  expect(branchHoursInput.safeParse({ operation: "inherit", id, expected, days: [1] }).success).toBe(false);
});
