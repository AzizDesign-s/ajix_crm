import { expect, it } from "vitest";
import { teamLifecycleInput } from "@/features/team/workspace-team-lifecycle-model";
it("validates bounded names and strict revision-bound lifecycle requests", () => {
  const id = "da736039-85d6-4e55-b1b9-c0380460afc5",
    expected = "2026-12-26T07:00:00Z";
  expect(teamLifecycleInput.parse({ operation: "create", name: "  Design  ", description: " Team  " })).toEqual({
    operation: "create",
    name: "Design",
    description: "Team",
  });
  expect(teamLifecycleInput.safeParse({ operation: "archive", id, expected }).success).toBe(true);
  expect(teamLifecycleInput.safeParse({ operation: "archive", id, expected, name: "ignored" }).success).toBe(false);
  expect(teamLifecycleInput.safeParse({ operation: "edit", id, expected, name: " ", description: "" }).success).toBe(
    false,
  );
  expect(teamLifecycleInput.safeParse({ operation: "restore", id, expected: "invalid" }).success).toBe(false);
  expect(teamLifecycleInput.safeParse({ operation: "create", name: "x".repeat(81), description: "" }).success).toBe(
    false,
  );
});
