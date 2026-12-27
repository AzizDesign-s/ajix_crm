import { expect, test } from "vitest";
import { workspaceInviteShortcut } from "@/features/team/workspace-invite-shortcut-model";
import type { WorkspaceContext } from "@/lib/permissions";
const ctx: Pick<WorkspaceContext, "permissions" | "role" | "modules" | "accessLevel" | "membership"> = {
  permissions: { "team.read": "all", "team.manage": "team" },
  role: { id: "role", key: "manager", name: "Manager", is_superuser: false, rank: 10 },
  modules: [],
  accessLevel: "write",
  membership: { id: "member", team_id: "team", department_id: null, job_title: null },
};
test("authorized team and whole-workspace managers open the existing manual invitation flow only", () => {
  expect(workspaceInviteShortcut(ctx, "aal2")).toBe("/app/team/bulk-invitations");
  expect(workspaceInviteShortcut({ ...ctx, permissions: { "team.read": "all", "team.manage": "all" } }, "aal2")).toBe(
    "/app/team/bulk-invitations",
  );
});
test("requires fresh full workspace write authority, read access, scope and MFA", () => {
  expect(workspaceInviteShortcut(ctx, "aal1")).toBeNull();
  expect(workspaceInviteShortcut({ ...ctx, accessLevel: "read" }, "aal2")).toBeNull();
  expect(workspaceInviteShortcut({ ...ctx, membership: { ...ctx.membership, team_id: null } }, "aal2")).toBeNull();
  expect(workspaceInviteShortcut({ ...ctx, permissions: { "team.manage": "all" } }, "aal2")).toBeNull();
  expect(
    workspaceInviteShortcut({ ...ctx, permissions: { "team.read": "all", "team.manage": "own" } }, "aal2"),
  ).toBeNull();
});
