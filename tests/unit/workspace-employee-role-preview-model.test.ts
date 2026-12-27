import { expect, it } from "vitest";
import { employeeRolePreviewDefinition } from "@/features/team/workspace-employee-role-preview-model";
import { effectiveRolePreview } from "@/features/roles/workspace-effective-role-model";
import type { WorkspaceContext } from "@/lib/permissions";
const id = "718722a0-b720-4a88-b53f-4edc0e5d06f4",
  employee = { role: "Standard User", status: "active", license: "full" };
const ctx = {
  accessLevel: "write",
  modules: ["roles", "leads"],
  permissions: { "roles.read": "all" },
  role: { is_superuser: false },
} as unknown as WorkspaceContext;
const role = {
  id,
  name: "Standard User",
  archived_at: null,
  is_superuser: false,
  role_permissions: [{ permission_key: "leads.read", scope: "own" }],
  field_permissions: [],
};
const catalogue = [
  { key: "leads.read", module_key: "leads", action: "read", supports_scope: true },
  { key: "leads.update", module_key: "leads", action: "update", supports_scope: true },
];
it("derives actual saved assigned role grants, not the reviewing actor's grant", () => {
  const definition = employeeRolePreviewDefinition(ctx, employee, id, role, catalogue);
  expect(definition).not.toBeNull();
  expect(effectiveRolePreview(definition!)).toEqual([
    { key: "leads.read", module: "leads", status: "eligible", scope: "own" },
    { key: "leads.update", module: "leads", status: "notGranted", scope: null },
  ]);
});
it("fails closed for nonactive/restricted employees, mismatched/archived role, unreadable data or lacking role read", () => {
  for (const variant of [
    { ...employee, status: "deactivated" },
    { ...employee, license: "lite" },
    { ...employee, license: "billing" },
  ])
    expect(employeeRolePreviewDefinition(ctx, variant, id, role, catalogue)).toBeNull();
  expect(employeeRolePreviewDefinition(ctx, employee, id, { ...role, name: "Changed" }, catalogue)).toBeNull();
  expect(
    employeeRolePreviewDefinition(ctx, employee, id, { ...role, archived_at: "2026-12-26" }, catalogue),
  ).toBeNull();
  expect(employeeRolePreviewDefinition(ctx, employee, id, role, [])).toBeNull();
  expect(employeeRolePreviewDefinition({ ...ctx, permissions: {} }, employee, id, role, catalogue)).toBeNull();
});
