import { describe, expect, it } from "vitest";
import { onboardingTaskList } from "@/features/platform/organization-onboarding-task-model";

describe("onboarding sign-off proof", () => {
  it("accepts the prior task payload without fabricated sign-offs", () => {
    expect(onboardingTaskList.parse({ tasks: [], staff: null }).signoffs).toBeUndefined();
  });
  it("keeps only the limited history projection", () => {
    const proof = { id: "00000000-0000-4000-8000-000000000001", name: "QA Admin", at: "2026-12-19T10:00:00+00:00" };
    expect(
      onboardingTaskList.parse({ tasks: [], staff: null, signoffs: [{ ...proof, email: "excluded@example.invalid" }] })
        .signoffs,
    ).toEqual([proof]);
  });
});
