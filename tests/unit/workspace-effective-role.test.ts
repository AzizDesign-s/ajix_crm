import { describe, expect, it } from "vitest";
import { effectiveRolePreview } from "@/features/roles/workspace-effective-role-model";

const permissions = [
  { key: "audit.read", module_key: "settings", action: "read", supports_scope: false },
  { key: "leads.read", module_key: "leads", action: "read", supports_scope: true },
  { key: "leads.update", module_key: "leads", action: "update", supports_scope: true },
  { key: "contacts.read", module_key: "contacts", action: "read", supports_scope: true },
  { key: "leads.delete", module_key: "leads", action: "delete", supports_scope: true },
];
const grants = [
  { permission_key: "audit.read", scope: "all" },
  { permission_key: "leads.read", scope: "team" },
  { permission_key: "leads.update", scope: "own" },
  { permission_key: "contacts.read", scope: "all" },
] as const;
const definition = {
  permissions,
  grants: [...grants],
  modules: ["settings", "leads"],
  superuser: false,
  access: "read",
  license: "full",
} satisfies Parameters<typeof effectiveRolePreview>[0];
describe("effective saved role preview", () => {
  it("separates scope, disabled modules and read-only actions", () => {
    const rows = effectiveRolePreview(definition);
    expect(rows?.map((r) => [r.status, r.scope])).toEqual([
      ["eligible", null],
      ["eligible", "team"],
      ["readOnly", "own"],
      ["moduleUnavailable", "all"],
      ["notGranted", null],
    ]);
  });
  it("does not simulate Lite/Billing and does not fabricate an absent module for superusers", () => {
    expect(effectiveRolePreview({ ...definition, license: "lite" })).toBeNull();
    expect(effectiveRolePreview({ ...definition, license: "billing" })).toBeNull();
    expect(effectiveRolePreview({ ...definition, superuser: true, access: "write" })?.[3]?.status).toBe(
      "moduleUnavailable",
    );
    expect(effectiveRolePreview({ ...definition, superuser: true, access: "write" })?.[4]).toMatchObject({
      status: "eligible",
      scope: "all",
    });
  });
});
