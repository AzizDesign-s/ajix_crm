import { describe, expect, it } from "vitest";
import { reportingForest } from "@/features/team/workspace-reporting-hierarchy";

describe("reporting hierarchy projection rendering", () => {
  it("preserves visible nested relationships and renders an omitted manager as an unlinked top-level entry", () => {
    const graph = reportingForest([
      { id: "child", name: "Child", manager_id: "manager" },
      { id: "manager", name: "Manager", manager_id: "not-in-projection" },
      { id: "other", name: "Other", manager_id: null },
    ]);
    expect(graph.map(({ id, reports }) => [id, reports.map((r) => r.id)])).toEqual([
      ["manager", ["child"]],
      ["other", []],
    ]);
  });
  it("renders malformed cycles without recursively following them", () => {
    expect(
      reportingForest([
        { id: "a", name: null, manager_id: "b" },
        { id: "b", name: null, manager_id: "a" },
      ]).map((node) => node.reports.length),
    ).toEqual([0, 0]);
  });
});
