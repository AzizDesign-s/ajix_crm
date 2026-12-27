import { describe, expect, it } from "vitest";
import {
  applyWorkspaceListView,
  captureWorkspaceListView,
  readWorkspaceListView,
} from "@/components/data-table/workspace-list-view-model";
describe("Deals personal settings", () => {
  it("captures only status and safe sorts and applies without changing advanced, search or private IDs", () => {
    const current = new URLSearchParams(
      "status=won&dealStage=one&owner=two&pipeline=three&q=Customer&dealCloseFrom=2026-12-01",
    );
    expect(captureWorkspaceListView("deals", current, "expected_close_date", "asc")).toEqual({
      sort: "expected_close_date",
      direction: "asc",
      filters: { status: "won" },
    });
    expect(captureWorkspaceListView("deals", current, "value", "desc")).toEqual({
      sort: null,
      direction: null,
      filters: { status: "won" },
    });
    const saved = readWorkspaceListView(
      "deals",
      JSON.stringify({ sort: "name", direction: "desc", filters: { status: "open", owner: "private", q: "client" } }),
    )!;
    const applied = applyWorkspaceListView("deals", current, saved);
    expect(applied.get("status")).toBe("open");
    expect(applied.get("sort")).toBe("name");
    // A view replaces the choices it can hold, and leaves search and dates alone.
    for (const key of ["owner", "pipeline"]) expect(applied.has(key)).toBe(false);
    for (const key of ["dealStage", "q", "dealCloseFrom"]) expect(applied.get(key)).toBe(current.get(key));
  });
});
