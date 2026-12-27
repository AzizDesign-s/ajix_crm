import { expect, it } from "vitest";
import { mayArchiveRole, roleArchiveInput } from "@/features/roles/workspace-role-archive-model";
import type { WorkspaceContext } from "@/lib/permissions";
const viewer = {
  role: { id: "actor", is_superuser: false, rank: 50 },
  permissions: { "roles.manage": "all" },
  modules: ["roles"],
  accessLevel: "write",
} as unknown as WorkspaceContext;
const role = { id: "target", rank: 20, is_system: false, is_superuser: false };
it("requires verified MFA and authority over a custom non-self role", () => {
  expect(mayArchiveRole(viewer, role, "aal2")).toBe(true);
  expect(mayArchiveRole(viewer, role, "aal1")).toBe(false);
  expect(mayArchiveRole(viewer, { ...role, id: "actor" }, "aal2")).toBe(false);
  expect(mayArchiveRole(viewer, { ...role, rank: 50 }, "aal2")).toBe(false);
  expect(mayArchiveRole(viewer, { ...role, is_system: true }, "aal2")).toBe(false);
  expect(mayArchiveRole(viewer, { ...role, is_superuser: true }, "aal2")).toBe(false);
  expect(roleArchiveInput.safeParse({ id: "bad", operation: "archive", expected: "bad" }).success).toBe(false);
});
