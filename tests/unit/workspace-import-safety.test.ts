import { describe, expect, it } from "vitest";
import { canUseImport, recheckStagedImport } from "@/features/imports/safety";
import type { WorkspaceContext } from "@/lib/permissions";
import { IMPORT_FIELDS, suggestMapping } from "@/lib/import";

describe("workspace import safety", () => {
  it("uses canonical companies permission, denies read-only writes and restricted fields", () => {
    const ctx = {
      accessLevel: "write",
      role: { is_superuser: false },
      modules: ["companies"],
      permissions: { "companies.import": "own" },
      fieldPermissions: [],
    } as unknown as WorkspaceContext;
    expect(canUseImport(ctx, "company", true)).toBe(true);
    expect(canUseImport({ ...ctx, accessLevel: "read" }, "company", true)).toBe(false);
    expect(
      canUseImport(
        { ...ctx, fieldPermissions: [{ entity: "company", field: "email", access: "hidden" }] },
        "company",
        false,
      ),
    ).toBe(false);
  });

  it("no customer or ownership identifiers can pass from staging to actual insert", () => {
    expect(
      recheckStagedImport("company", {
        name: "Example QA",
        email: "QA@example.test",
        owner_id: "other",
        organization_id: "other",
        raw: { x: 1 },
      }),
    ).toEqual({ name: "Example QA", email: "qa@example.test" });
    expect(recheckStagedImport("product", { name: "Synthetic", unit_price: "invalid" })).toBeNull();
    expect(recheckStagedImport("lead", { first_name: { private: "ignored" } })).toBeNull();
  });

  it("auto-maps all template headings for all four lists", () => {
    for (const [entity, fields] of Object.entries(IMPORT_FIELDS)) {
      const ids = fields.map(({ key }) => key);
      expect(suggestMapping(entity as keyof typeof IMPORT_FIELDS, ids)).toEqual(
        Object.fromEntries(ids.map((key) => [key, key])),
      );
    }
  });
});
