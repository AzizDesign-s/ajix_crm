import { expect, it } from "vitest";
import { matchingCountUnchanged, parseMatchingExport, parseSelectedExport } from "@/lib/selected-workspace-export";
import { MAX_WORKSPACE_EXPORT_ROWS, planWorkspaceExport, workspaceExportSearch } from "@/lib/workspace-export";
import { parseListParams } from "@/lib/list-params";

it("rejects over-cap, nonnumeric, ambiguous and incomplete matching confirmations", () => {
  for (const expectedCount of [0, -1, 1.5, "10", MAX_WORKSPACE_EXPORT_ROWS + 1]) {
    expect(parseMatchingExport({ expectedCount, filters: "" })).toBeNull();
  }
  const ids = ["00000000-0000-4000-8000-000000000001"];
  const mixed = { ids, expectedCount: 1, filters: "" };
  expect(parseMatchingExport(mixed)).toBeNull();
  expect(parseSelectedExport(mixed)).toBeNull();
  expect(parseMatchingExport({ expectedCount: MAX_WORKSPACE_EXPORT_ROWS, filters: "" })?.expectedCount).toBe(
    MAX_WORKSPACE_EXPORT_ROWS,
  );
  expect(matchingCountUnchanged(10, 11)).toBe(false);
  expect(matchingCountUnchanged(10, null)).toBe(false);
  expect(matchingCountUnchanged(10, 10)).toBe(true);
});

it("uses the existing Leads list semantics for q, sort, exclusions and explicit owner scope", () => {
  const filters =
    "view=active&owner=me&status=accepted&priority=high&q=An%20Example&sort=priority&dir=asc&page=3&size=50";
  const body = parseMatchingExport({ expectedCount: 85, filters })!;
  const plan = planWorkspaceExport("leads", body.filters, new Set(), "current-user");
  const list = parseListParams(Object.fromEntries(body.filters), {
    defaultSort: "created_at",
    sortable: ["created_at", "priority"],
    filters: ["view", "owner", "status", "priority"],
  });
  expect(plan).toMatchObject({
    q: list.q,
    sort: list.sort,
    direction: list.direction,
    view: list.filters.view,
    filters: [
      ["status", "status_id", list.filters.status],
      ["owner", "owner_id", "current-user"],
      ["priority", "priority", list.filters.priority],
    ],
  });
  expect(planWorkspaceExport("leads", body.filters, new Set(["owner_id"]), "current-user")).toMatchObject({
    error: "forbidden",
  });
});

it("does not widen punctuation-only search and retains safe search escaping", () => {
  expect(workspaceExportSearch('(),"', ["name"])).toBeNull();
  expect(workspaceExportSearch("Dune", ["name", "description"])).toBe("name.ilike.%Dune%,description.ilike.%Dune%");
  expect(workspaceExportSearch("Dune", [])).toBeNull();
});
