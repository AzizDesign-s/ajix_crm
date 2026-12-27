import { describe, expect, it } from "vitest";
import { filterWorkspaceRoles } from "@/features/roles/workspace-role-search";

const rows = [
  { id: "internal-1", name: "Sales Manager", description: "Customer follow-up" },
  { id: "internal-2", name: "Finance", description: null },
  { id: "internal-3", name: "\u0625\u062f\u0627\u0631\u0629", description: "Reports" },
];
describe("workspace role directory search", () => {
  it("matches visible names and descriptions literally, preserving order", () => {
    expect(filterWorkspaceRoles(rows, " SALES ")).toEqual([rows[0]]);
    expect(filterWorkspaceRoles(rows, "reports")).toEqual([rows[2]]);
    expect(filterWorkspaceRoles(rows, "\u0625\u062f\u0627\u0631\u0629")).toEqual([rows[2]]);
  });
  it("does not match internal IDs or interpret patterns", () => {
    expect(filterWorkspaceRoles(rows, "internal-1")).toEqual([]);
    expect(filterWorkspaceRoles(rows, "%")).toEqual([]);
  });
  it("handles empty search without changing results", () => {
    expect(filterWorkspaceRoles(rows, " ")).toEqual(rows);
  });
});
