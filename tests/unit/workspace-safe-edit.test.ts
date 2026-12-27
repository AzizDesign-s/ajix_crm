import { describe, expect, it } from "vitest";
import { editableProjectedFields, projectedEditPatch } from "@/features/crm/workspace-safe-edit-model";
import type { WorkspaceContext } from "@/lib/permissions";

const ctx = {
  accessLevel: "write",
  userId: "self",
  role: { is_superuser: false },
  modules: ["contacts"],
  permissions: { "contacts.update": "own" },
  fieldPermissions: [
    { entity: "contact", field: "phone", access: "read" },
    { entity: "contact", field: "email", access: "hidden" },
  ],
} as unknown as WorkspaceContext;

describe("limited record editing", () => {
  it("requires applicable write access and present editable projected fields", () => {
    const row = {
      owner_id: "self",
      first_name: "Fixture",
      last_name: null,
      email: "hidden@example.test",
      phone: "123",
      status: "active",
      description: "Not a contact field",
    };
    expect(editableProjectedFields(ctx, "contacts", row).map((f) => f.key)).toEqual(["first_name", "last_name"]);
    expect(editableProjectedFields({ ...ctx, accessLevel: "read" }, "contacts", row)).toEqual([]);
    expect(editableProjectedFields(ctx, "contacts", { ...row, owner_id: "other" })).toEqual([]);
    expect(editableProjectedFields(ctx, "contacts", { owner_id: "self", full_name: "Derived" })).toEqual([]);
  });
  it("rejects forged fields and blank required names, permits nullable text and detects no change", () => {
    const fields = editableProjectedFields(ctx, "contacts", {
      owner_id: "self",
      first_name: "Fixture",
      last_name: "Sample",
    });
    expect(projectedEditPatch(fields, { owner_id: "other" })).toBeNull();
    expect(projectedEditPatch(fields, { first_name: " " })).toBeNull();
    expect(projectedEditPatch(fields, { first_name: "Fixture", last_name: " " })).toEqual({ last_name: null });
    expect(projectedEditPatch(fields, { first_name: "Fixture" })).toEqual({});
  });
  it("validates email and never offers unprojected description", () => {
    const c = { ...ctx, permissions: { "companies.update": "all" as const }, modules: ["companies"] };
    const fields = editableProjectedFields(c, "companies", { name: "Test", email: null });
    expect(fields.map((field) => field.key)).toEqual(["name", "email"]);
    expect(projectedEditPatch(fields, { email: "malformed" })).toBeNull();
    expect(projectedEditPatch(fields, { email: "a@example.test" })).toEqual({ email: "a@example.test" });
  });
});
