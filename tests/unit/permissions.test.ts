import { describe, expect, it } from "vitest";
import { can, canActOnRecord, canWrite, fieldAccess, redactFields, scopeCovers, scopeOf } from "@/lib/permissions";

const base = {
  accessLevel: "write" as const,
  modules: ["leads", "deals"],
  role: { id: "r", key: "sales", name: "Sales", is_superuser: false, rank: 10 },
  permissions: { "leads.read": "own" as const, "leads.update": "team" as const, "deals.read": "all" as const },
  fieldPermissions: [{ entity: "lead", field: "estimated_value", access: "hidden" as const }],
  userId: "u1",
};

describe("permissions", () => {
  it("requires both the permission and an enabled module", () => {
    expect(can(base, "leads.read")).toBe(true);
    expect(can(base, "leads.delete")).toBe(false);
    expect(can({ ...base, modules: ["deals"] }, "leads.read")).toBe(false);
  });

  it("blocks writes in read-only (expired subscription) workspaces", () => {
    expect(canWrite(base, "leads.update")).toBe(true);
    expect(canWrite({ ...base, accessLevel: "read" }, "leads.update")).toBe(false);
    expect(can({ ...base, accessLevel: "none" }, "leads.read")).toBe(false);
  });

  it("resolves record scopes", () => {
    expect(scopeOf(base, "leads.read")).toBe("own");
    expect(scopeCovers("team", "own")).toBe(true);
    expect(scopeCovers("own", "team")).toBe(false);
    expect(canActOnRecord(base, "leads.read", "u1")).toBe(true);
    expect(canActOnRecord(base, "leads.read", "u2")).toBe(false);
    expect(canActOnRecord(base, "leads.update", "u2", true)).toBe(true);
    expect(canActOnRecord(base, "deals.read", "anyone")).toBe(true);
  });

  it("redacts hidden fields for non-admins only", () => {
    expect(fieldAccess(base, "lead", "estimated_value")).toBe("hidden");
    expect(redactFields(base, "lead", { name: "A", estimated_value: 5 })).toEqual({ name: "A" });
    const admin = { ...base, role: { ...base.role, is_superuser: true } };
    expect(redactFields(admin, "lead", { name: "A", estimated_value: 5 })).toEqual({ name: "A", estimated_value: 5 });
  });
});

it("does not expose hidden values through derived list presentation cells", () => {
  const restricted = {
    ...base,
    fieldPermissions: [
      { entity: "lead", field: "email", access: "hidden" as const },
      { entity: "lead", field: "owner_id", access: "hidden" as const },
      { entity: "deal", field: "value", access: "hidden" as const },
      { entity: "contact", field: "first_name", access: "hidden" as const },
    ],
  };
  expect(
    redactFields(restricted, "lead", {
      email: "hidden",
      phone: "visible",
      contact: "hidden / visible",
      owner_id: "hidden",
      owner_name: "hidden",
      id: "1",
    }),
  ).toEqual({ phone: "visible", id: "1" });
  expect(redactFields(restricted, "deal", { value: 10, probability: 100, weighted: 10, id: "1" })).toEqual({
    probability: 100,
    id: "1",
  });
  expect(
    redactFields(restricted, "contact", { first_name: "hidden", last_name: "hidden", full_name: "hidden", id: "1" }),
  ).toEqual({ id: "1" });
});
