import { describe, expect, it } from "vitest";
import type { WorkspaceContext } from "@/lib/permissions";
import { workspaceDataTools, workspaceTrackedStorage } from "@/features/settings/workspace-data-management-model";

const ctx = {
  role: { is_superuser: false },
  accessLevel: "write",
  modules: ["settings", "leads", "deals", "products"],
  fieldPermissions: [],
  organization: { storage_used_bytes: 0 },
  subscription: { storage_limit_mb: 4 },
  permissions: {
    "settings.manage": "all",
    "leads.import": "all",
    "leads.export": "all",
    "leads.read": "own",
    "deals.export": "all",
    "deals.read": "all",
    "products.import": "all",
  },
} as unknown as WorkspaceContext;
describe("workspace data management tools", () => {
  it("uses real import/export availability and shows nothing without authorized Full settings access", () => {
    expect(workspaceDataTools(ctx, "full")).toEqual([
      { module: "leads", importHref: "/app/leads/import", exportHref: "/api/export/leads" },
      { module: "deals", importHref: null, exportHref: "/api/export/deals" },
      { module: "products", importHref: "/app/products/import", exportHref: null },
    ]);
    for (const license of ["lite", "billing", null]) expect(workspaceDataTools(ctx, license)).toEqual([]);
    expect(workspaceDataTools({ ...ctx, permissions: { "leads.read": "all", "leads.export": "all" } }, "full")).toEqual(
      [],
    );
  });
  it("blocks read-only imports, hidden raw access, and imports against read-only fields", () => {
    const restricted = {
      ...ctx,
      fieldPermissions: [
        { entity: "lead", field: "phone", access: "hidden" as const },
        { entity: "product", field: "unit_price", access: "read" as const },
      ],
    };
    expect(workspaceDataTools(restricted, "full")).toEqual([
      { module: "deals", importHref: null, exportHref: "/api/export/deals" },
    ]);
    expect(workspaceDataTools({ ...ctx, accessLevel: "read" }, "full").every((tool) => !tool.importHref)).toBe(true);
    expect(workspaceDataTools({ ...ctx, modules: ["settings"] }, "full")).toEqual([]);
  });
  it("does not invent a usage value or plan quota", () => {
    expect(workspaceTrackedStorage(ctx)).toEqual({ used: 0, limit: 4194304 });
    expect(workspaceTrackedStorage({ ...ctx, subscription: null })).toEqual({ used: 0, limit: null });
    expect(
      workspaceTrackedStorage({ ...ctx, organization: { ...ctx.organization, storage_used_bytes: NaN } }),
    ).toBeNull();
    expect(workspaceTrackedStorage({ ...ctx, permissions: {} })).toBeNull();
  });
});
