import { describe, expect, it } from "vitest";
import { onboardingTaskInput, onboardingTaskList } from "@/features/platform/organization-onboarding-task-model";

describe("workspace onboarding tasks", () => {
  const assignee = "550e8400-e29b-41d4-a716-446655440000";
  it("accepts a bounded task for an explicit assignee and known status", () => {
    expect(onboardingTaskInput.parse({ label: "  Review setup ", assignee, status: "open" })).toEqual({
      label: "Review setup",
      assignee,
      status: "open",
    });
    for (const input of [
      { label: " ", assignee, status: "open" },
      { label: "a".repeat(121), assignee, status: "open" },
      { label: "Check", assignee: "", status: "open" },
      { label: "Check", assignee, status: "cancelled" },
    ]) {
      expect(onboardingTaskInput.safeParse(input).success).toBe(false);
    }
  });
  it("preserves a read-only list and does not confuse absent data with no tasks", () => {
    expect(onboardingTaskList.parse({ staff: null, tasks: [] }).staff).toBeNull();
    expect(onboardingTaskList.safeParse(null).success).toBe(false);
  });
});
