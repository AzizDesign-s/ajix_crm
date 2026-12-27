import { describe, expect, it } from "vitest";
import {
  comparableRoles,
  compareRoleConfiguration,
  type ComparisonRole,
} from "@/features/roles/workspace-role-comparison";
const left: ComparisonRole = {
  id: "left",
  name: "Sales",
  rank: 20,
  is_superuser: false,
  role_permissions: [
    { permission_key: "leads.read", scope: "own" },
    { permission_key: "settings.manage", scope: "team" },
  ],
  field_permissions: [{ entity: "lead", field: "email", access: "hidden" }],
};
const right: ComparisonRole = {
  id: "right",
  name: "Lead Manager",
  rank: 40,
  is_superuser: false,
  role_permissions: [
    { permission_key: "leads.read", scope: "team" },
    { permission_key: "settings.manage", scope: "all" },
  ],
  field_permissions: [],
};
const permissions = [
  { key: "leads.read", module_key: "leads", supports_scope: true },
  { key: "settings.manage", module_key: "settings", supports_scope: false },
];
describe("workspace role comparison", () => {
  it("keeps disabled module context separate from actual saved grant differences", () => {
    const result = compareRoleConfiguration(left, right, permissions, []);
    expect(result.groups.get("leads")).toEqual({
      active: false,
      actions: [{ key: "leads.read", left: "own", right: "team", changed: true }],
    });
    expect(result.groups.has("settings")).toBe(false);
    expect(result.fields).toEqual([{ key: "lead.email", left: "hidden", right: "default", changed: true }]);
  });
  it("shows superuser access distinctly and keeps system module activation", () => {
    const result = compareRoleConfiguration(left, { ...right, is_superuser: true }, permissions, [], false);
    expect(result.groups.get("settings")).toMatchObject({
      active: true,
      actions: [{ left: "granted", right: "granted", changed: false }],
    });
    expect(result.groups.get("leads")?.actions[0]?.right).toBe("all");
    expect(result.fields[0]?.right).toBe("superuser");
  });
  it("permits own and lower roles for a delegated administrator, not peers or higher roles", () => {
    const roles = [
      left,
      right,
      { ...left, id: "peer", rank: 40 },
      { ...left, id: "protected", rank: 1, is_superuser: true },
    ];
    expect(comparableRoles(roles, right).map(({ id }) => id)).toEqual(["left", "right"]);
    expect(comparableRoles(roles, { ...right, is_superuser: true })).toHaveLength(4);
  });
});
