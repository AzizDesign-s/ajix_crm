import { describe, expect, it } from "vitest";
import { parseSharedTableLayout } from "@/components/data-table/workspace-shared-table-layout-model";
describe("shared display layouts", () => {
  it("accepts Contacts-specific hidden columns for role defaults", () => {
    expect(
      parseSharedTableLayout("contacts", {
        order: ["company_name", "email", "phone"],
        hidden: ["phone"],
        density: "compact",
      }).success,
    ).toBe(true);
  });
  it("accepts Deals order, visibility and density", () => {
    expect(
      parseSharedTableLayout("deals", {
        order: ["stage_name", "value", "weighted", "owner_name"],
        hidden: ["contact_name"],
        density: "spacious",
      }).success,
    ).toBe(true);
  });
  it("rejects unrelated or repeated column identifiers", () => {
    expect(
      parseSharedTableLayout("contacts", { order: ["stage_name"], hidden: [], density: "comfortable" }).success,
    ).toBe(false);
    expect(
      parseSharedTableLayout("deals", { order: ["value", "value"], hidden: [], density: "comfortable" }).success,
    ).toBe(false);
  });
});
