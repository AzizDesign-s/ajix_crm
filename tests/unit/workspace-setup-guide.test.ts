import { expect, test } from "vitest";
import {
  workspaceSetupSteps as steps,
  guidedWorkspaceStep,
  nextGuidedWorkspaceStep,
  setupReadyForReview,
} from "@/features/settings/workspace-setup-model";
test("guides through pending required steps before optional work, without certifying them", () => {
  expect(guidedWorkspaceStep({}, steps)?.key).toBe("profile");
  expect(guidedWorkspaceStep({ profile: "reviewed" }, steps)?.key).toBe("business");
  expect(guidedWorkspaceStep({ profile: "reviewed", business: "reviewed" }, steps)?.key).toBe("review");
  expect(guidedWorkspaceStep({ profile: "reviewed", business: "reviewed", review: "reviewed" }, steps)?.key).toBe(
    "branding",
  );
  expect(setupReadyForReview({}, steps.at(-1)!)).toBe(false);
});
test("never selects an unavailable requested step and respects an explicit authorized selection", () => {
  const accessible = steps.filter((s) => s.key !== "sales");
  expect(guidedWorkspaceStep({}, accessible, "sales")?.key).toBe("profile");
  expect(guidedWorkspaceStep({}, accessible, "team")?.key).toBe("team");
  expect(nextGuidedWorkspaceStep({}, accessible, "profile")?.key).toBe("business");
  expect(guidedWorkspaceStep({}, [])).toBeNull();
});
