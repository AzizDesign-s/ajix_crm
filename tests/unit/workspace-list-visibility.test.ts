import { describe, expect, it } from "vitest";
import { visibleWorkspaceFields, visibleWorkspaceFilters, workspaceListSearch } from "@/lib/workspace-list-visibility";
const ctx = {
  role: { id: "r", name: "Restricted", key: "standard", rank: 10, is_superuser: false },
  fieldPermissions: [
    { entity: "lead", field: "email", access: "hidden" as const },
    { entity: "lead", field: "owner_id", access: "hidden" as const },
    { entity: "lead", field: "score", access: "hidden" as const },
    { entity: "deal", field: "value", access: "hidden" as const },
  ],
};
describe("workspace list permissions", () => {
  it("only searches visible fields, never hidden aliases", () => {
    expect(workspaceListSearch(ctx, "lead", ["email", "full_name", "phone"], "Aji")).toBe(
      "full_name.ilike.%Aji%,phone.ilike.%Aji%",
    );
    expect(workspaceListSearch(ctx, "lead", ["email"], "Aji")).toBeNull();
    expect(workspaceListSearch(ctx, "lead", ["full_name"], "a,b")).toBe("full_name.ilike.%a b%");
  });
  it("prevents hidden sorts, filter and derived columns", () => {
    expect(visibleWorkspaceFields(ctx, "lead", ["score", "owner_name", "full_name", "contact"])).toEqual(["full_name"]);
    expect(visibleWorkspaceFields(ctx, "deal", ["weighted", "name", "value"])).toEqual(["name"]);
    expect(visibleWorkspaceFilters(ctx, "lead", [{ key: "owner" }, { key: "status" }])).toEqual([{ key: "status" }]);
  });
});
