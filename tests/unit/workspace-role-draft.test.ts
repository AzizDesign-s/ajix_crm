import { describe, expect, it } from "vitest";
import type { WorkspaceContext } from "@/lib/permissions";
import { draftWorkspaceRole, mayDraftRole } from "@/features/roles/workspace-role-draft";

const actor = {
  role: { id: "actor", key: "manager", name: "Manager", rank: 40, is_superuser: false },
  permissions: { "leads.read": "team", "leads.update": "own", "products.read": "all" },
  fieldPermissions: [
    { entity: "lead", field: "email", access: "hidden" },
    { entity: "lead", field: "phone", access: "read" },
  ],
} as Pick<WorkspaceContext, "role" | "permissions" | "fieldPermissions">;
const source = {
  id: "own-lower",
  name: "Seller",
  description: null,
  rank: 30,
  is_superuser: false,
  role_permissions: [
    { permission_key: "leads.read", scope: "team" as const },
    { permission_key: "leads.update", scope: "all" as const },
    { permission_key: "products.read", scope: "all" as const },
  ],
  field_permissions: [
    { entity: "lead", field: "email", access: "read" as const },
    { entity: "contact", field: "owner_id", access: "hidden" as const },
  ],
};
const catalogue = [
  { key: "leads.read", supports_scope: true },
  { key: "leads.update", supports_scope: true },
];

describe("role duplication drafts", () => {
  it("includes only active, delegable grants at their exact saved scope", () => {
    expect(draftWorkspaceRole(source, actor, catalogue)).toMatchObject({
      grants: { "leads.read": "team" },
      omittedGrants: 2,
      rank: 30,
      isSystem: false,
      isSuperuser: false,
    });
  });
  it("preserves the stricter field rule rather than granting the source's broader field access", () => {
    expect(draftWorkspaceRole(source, actor, catalogue)?.fieldRules).toEqual([
      { entity: "lead", field: "email", access: "hidden" },
      { entity: "contact", field: "owner_id", access: "hidden" },
      { entity: "lead", field: "phone", access: "read" },
    ]);
  });
  it("rejects administrator and peer/higher role sources; own draft is capped below the actor", () => {
    expect(mayDraftRole({ ...source, rank: 40 }, actor.role)).toBe(false);
    expect(mayDraftRole({ ...source, is_superuser: true }, { ...actor.role, is_superuser: true })).toBe(false);
    expect(draftWorkspaceRole({ ...source, id: "actor", rank: 40 }, actor, catalogue)?.rank).toBe(39);
  });
  it("refuses a draft that would have to drop an unsupported restriction", () => {
    expect(
      draftWorkspaceRole(
        { ...source, field_permissions: [{ entity: "other", field: "private", access: "hidden" }] },
        actor,
        catalogue,
      ),
    ).toBeNull();
  });
});
