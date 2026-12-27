import { expect, it } from "vitest";
import { currentPageSelectedIds, parseSelectedExport, selectedRowsMatch } from "@/lib/selected-workspace-export";
import { planWorkspaceExport } from "@/lib/workspace-export";

const first = "00000000-0000-4000-8000-000000000001";
const second = "00000000-0000-4000-8000-000000000002";
const third = "00000000-0000-4000-8000-000000000003";

it("selects only IDs currently rendered and requires an exact permission-filtered response", () => {
  expect(currentPageSelectedIds([{ id: first }, { id: second }], { [first]: true, [third]: true })).toEqual([first]);
  const requested = new Set([first, second]);
  expect(selectedRowsMatch(requested, [{ id: second }, { id: first }])).toBe(true);
  expect(selectedRowsMatch(requested, [{ id: first }])).toBe(false);
  expect(selectedRowsMatch(requested, [{ id: first }, { id: third }])).toBe(false);
  expect(selectedRowsMatch(requested, [{ id: first }, { id: first }])).toBe(false);
});

it("rejects invalid, duplicate, empty or oversized ID payloads and unknown body fields", () => {
  expect(parseSelectedExport({ ids: [], filters: "" })).toBeNull();
  expect(parseSelectedExport({ ids: [first, first], filters: "" })).toBeNull();
  expect(parseSelectedExport({ ids: ["not-id"], filters: "" })).toBeNull();
  expect(parseSelectedExport({ ids: Array.from({ length: 101 }, () => first), filters: "" })).toBeNull();
  expect(parseSelectedExport({ ids: [first], filters: "x".repeat(8193) })).toBeNull();
  expect(parseSelectedExport({ ids: [first], filters: "", superuser: true })).toBeNull();
});

it("composes current filters without disabling field-read checks", () => {
  const parsed = parseSelectedExport({
    ids: [first],
    filters: "owner=me&priority=high&view=active&leadMatch=any&leadPriority=high",
  })!;
  expect(planWorkspaceExport("leads", parsed.filters, new Set(["owner_id"]), "u")).toMatchObject({
    error: "forbidden",
  });
  expect(planWorkspaceExport("leads", parsed.filters, new Set(["email"]), "u")).toMatchObject({
    view: "active",
    filters: [
      ["owner", "owner_id", "u"],
      ["priority", "priority", "high"],
    ].sort(),
  });
  expect(parsed.filters.get("leadMatch")).toBe("any");
});
