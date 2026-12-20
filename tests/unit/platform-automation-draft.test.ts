import { expect, test } from "vitest";
import { automationDraftInput } from "@/features/platform/automation-draft-model";

test("accepts existing preview windows and trims draft names", () => {
  expect(automationDraftInput.parse({ name: " Renewal ", days: "30" })).toEqual({ name: "Renewal", days: "30" });
});

test("rejects unsupported windows, empty names, and oversized names", () => {
  for (const candidate of [
    { name: "Renewal", days: "15" },
    { name: " ", days: "7" },
    { name: "x".repeat(81), days: "7" },
  ])
    expect(automationDraftInput.safeParse(candidate).success).toBe(false);
});
