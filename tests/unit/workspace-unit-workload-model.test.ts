import { expect, it } from "vitest";
import { unitWorkloadAccess, unitWorkloadRows } from "@/features/team/workspace-unit-workload-model";
import type { WorkspaceContext } from "@/lib/permissions";
const id = "da736039-85d6-4e55-b1b9-c0380460afc5";
const manager = {
  role: { is_superuser: false },
  membership: { team_id: id },
  modules: ["team", "activities"],
  accessLevel: "write",
  permissions: { "team.read": "all", "activities.read": "team" },
  fieldPermissions: [],
} as unknown as WorkspaceContext;
it("allows team scope with actual membership and denies own-only tasks or missing permission", () => {
  expect(unitWorkloadAccess(manager)).toBe(true);
  expect(unitWorkloadAccess({ ...manager, membership: { ...manager.membership, team_id: null } })).toBe(false);
  expect(unitWorkloadAccess({ ...manager, permissions: { "team.read": "all", "activities.read": "own" } })).toBe(false);
  expect(unitWorkloadAccess({ ...manager, permissions: { "activities.read": "all" } })).toBe(false);
});
it("validates count-only bounded groups, preserving unavailable counts and rejecting departments in team scope", () => {
  const row = { id, kind: "team", name: "Team", pending: 4, overdue: null, completed: 2 };
  expect(unitWorkloadRows.safeParse({ scope: "team", more: false, rows: [row] }).success).toBe(true);
  expect(
    unitWorkloadRows.safeParse({ scope: "team", more: false, rows: [{ ...row, kind: "department" }] }).success,
  ).toBe(false);
  expect(unitWorkloadRows.safeParse({ scope: "all", more: false, rows: [{ ...row, owner_id: id }] }).success).toBe(
    false,
  );
});
