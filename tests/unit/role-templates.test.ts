import { describe, expect, it } from "vitest";
import { buildRoleTemplate } from "@/features/roles/role-templates";

const catalogue = [
  { key: "leads.read", supports_scope: true },
  { key: "leads.assign", supports_scope: true },
  { key: "quotations.approve", supports_scope: true },
  { key: "dashboard.read", supports_scope: false },
  { key: "roles.manage", supports_scope: false },
];

describe("role template drafts", () => {
  it("never widens a scope or grants a permission that was not delegated", () => {
    expect(buildRoleTemplate("salesManager", catalogue, { "leads.read": "own", "leads.assign": "all" }, false)).toEqual(
      {
        "leads.assign": "team",
      },
    );
  });
  it("permits only independently row-scoped read surfaces and team approval", () => {
    expect(buildRoleTemplate("salesManager", catalogue, {}, true)).toEqual({
      "leads.read": "team",
      "leads.assign": "team",
      "quotations.approve": "team",
      "dashboard.read": "all",
    });
  });
  it("keeps the auditor read-only and filters unavailable catalogue entries", () => {
    expect(buildRoleTemplate("auditor", catalogue, {}, true)).toEqual({ "leads.read": "all", "dashboard.read": "all" });
  });
});

it("keeps restricted role templates commercially neutral and operationally minimal", () => {
  const available = [
    ...catalogue,
    { key: "activities.read", supports_scope: true },
    { key: "activities.update", supports_scope: true },
    { key: "settings.manage", supports_scope: false },
  ];
  expect(buildRoleTemplate("liteEmployee", available, {}, true)).toEqual({
    "activities.read": "own",
    "activities.update": "own",
  });
  expect(buildRoleTemplate("billingAdministrator", available, {}, true)).toEqual({});
});
