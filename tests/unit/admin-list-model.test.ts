import { describe, expect, it } from "vitest";
import { getListDestination, listPageWindow } from "@/components/platform/admin-list-model";

describe("Super Admin URL-backed list controls", () => {
  it("preserves scope, search and sort when clearing an unrelated filter", () => {
    const result = getListDestination(
      "/ar/admin/audit",
      "organization_id=cedar&q=run&sort=created&status=open&page=8",
      { status: "", page: "1" },
    );
    expect(result).toBe("/ar/admin/audit?organization_id=cedar&q=run&sort=created&page=1");
  });
  it("encodes localized search and resets only keys the caller patches", () => {
    const result = getListDestination("/ar/admin/support", "tab=access", { q: "دعم & QA", page: "1" });
    const parsed = new URL(result, "https://example.invalid");
    expect(parsed.searchParams.get("q")).toBe("دعم & QA");
    expect(parsed.searchParams.get("tab")).toBe("access");
  });
  it("shows exact partial ranges and accessible nearby pages without invalid ranges", () => {
    expect(listPageWindow(4, 10, 36)).toMatchObject({ from: 31, to: 36, window: [1, 2, 3, 4] });
    expect(listPageWindow(7, 10, 130).window).toEqual([1, "gap-6", 6, 7, 8, "gap-13", 13]);
    expect(listPageWindow(7, 10, 2)).toMatchObject({ from: 0, to: 0, current: 1 });
    expect(listPageWindow(1, 10, 0)).toMatchObject({ from: 0, to: 0, pages: 1 });
  });
});
