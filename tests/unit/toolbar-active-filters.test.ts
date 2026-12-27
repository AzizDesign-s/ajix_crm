import { expect, it } from "vitest";
import {
  activeToolbarFilters,
  changeToolbarFilters,
  activeToolbarChips,
  clearToolbarChips,
  describeGroupedToolbarFilter,
} from "@/components/data-table/toolbar-active-filters-model";
import { createdDateRangeKeys, parseCreatedDateRange } from "@/lib/created-date-range";
import { leadAdvancedKeys, parseLeadAdvancedFilter } from "@/features/leads/advanced-lead-filter-model";
import { dealAdvancedKeys, parseDealFilterGroup } from "@/features/deals/advanced-deal-filter-model";

const filters = [
  { key: "owner", label: "Owner", options: [{ value: "allowed", label: "Current owner" }] },
  { key: "status", label: "Status", options: [{ value: "active", label: "Active" }] },
  { key: "sort", label: "Sort", options: [{ value: "name", label: "Name" }] },
];

it("shows only configured filter/search labels and conceals unavailable raw values", () => {
  const params = new URLSearchParams("owner=private-id&status=active&q=Dune&sort=name&unknown=sensitive");
  expect(activeToolbarFilters(params, filters, "Search")).toEqual([
    { key: "q", label: "Search", value: "Dune", available: true },
    { key: "owner", label: "Owner", value: "", available: false },
    { key: "status", label: "Status", value: "Active", available: true },
  ]);
  expect(activeToolbarFilters(params, filters).map(({ key }) => key)).toEqual(["owner", "status"]);
});

it("clears only requested filters, restarts page, and retains sorting, page size and unrelated state", () => {
  const start = "owner=allowed&owner=duplicate&status=active&q=Dune&sort=name&dir=desc&pageSize=50&page=7&view=list";
  const single = new URLSearchParams(changeToolbarFilters(start, [["owner", null]]));
  expect(single.getAll("owner")).toEqual([]);
  expect(single.get("status")).toBe("active");
  expect(single.get("q")).toBe("Dune");
  const reset = new URLSearchParams(
    changeToolbarFilters(single.toString(), [
      ["status", null],
      ["q", null],
    ]),
  );
  expect(Object.fromEntries(reset)).toEqual({ sort: "name", dir: "desc", pageSize: "50", page: "1", view: "list" });
});

it("counts server-validated date and advanced groups as atomic filters and clears exactly their query keys", () => {
  const current = new URLSearchParams(
    "owner=allowed&status=active&q=Dune&createdFrom=2026-12-10&createdThrough=2026-12-22&leadMatch=any&leadPriority=urgent&sort=name&dir=desc&pageSize=50&page=7&view=active&other=kept",
  );
  const groups = [
    describeGroupedToolbarFilter(
      "lead-created",
      "Created date",
      createdDateRangeKeys,
      current,
      "2026-12-10 to 2026-12-22",
    ),
    describeGroupedToolbarFilter("lead-advanced", "Advanced filters", leadAdvancedKeys, current, "Any: Urgent"),
  ];
  const chips = activeToolbarChips(current, filters, "Search", groups);
  expect(chips).toHaveLength(5);
  expect(chips.at(-1)).toMatchObject({
    key: "group:lead-advanced",
    value: "Any: Urgent",
    available: true,
    keys: leadAdvancedKeys,
  });
  const dateOnly = new URLSearchParams(clearToolbarChips(current.toString(), [chips[3]!]));
  expect(parseCreatedDateRange(dateOnly, true)).toEqual({ ok: true, range: null });
  expect(parseLeadAdvancedFilter(dateOnly, { status: [], priority: true })).toMatchObject({
    ok: true,
    group: { mode: "any", priority: "urgent" },
  });
  const cleared = new URLSearchParams(clearToolbarChips(current.toString(), chips));
  expect(parseCreatedDateRange(cleared, true)).toEqual({ ok: true, range: null });
  expect(parseLeadAdvancedFilter(cleared, { status: [], priority: true })).toMatchObject({
    ok: true,
    group: { mode: "all", status: "", priority: "" },
  });
  expect(Object.fromEntries(cleared)).toEqual({
    sort: "name",
    dir: "desc",
    pageSize: "50",
    page: "1",
    view: "active",
    other: "kept",
  });
});

it("conceals stale or invalid grouped values while providing a way to atomically remove them", () => {
  const original = new URLSearchParams("dealMatch=any&dealStatus=open&dealCloseFrom=2026-12-10&dealCloseTo=2026-12-22");
  const safe = describeGroupedToolbarFilter(
    "deal-advanced",
    "Advanced filters",
    dealAdvancedKeys,
    original,
    "Any: Open, 2026-12-10 to 2026-12-22",
  );
  const injected = new URLSearchParams(original);
  injected.append("dealStage", "private-injected-id");
  const chips = activeToolbarChips(injected, [], undefined, [safe]);
  expect(chips).toEqual([
    { key: "group:deal-advanced", label: "Advanced filters", value: "", available: false, keys: dealAdvancedKeys },
  ]);
  expect(JSON.stringify(chips)).not.toContain("private-injected-id");
  const invalid = describeGroupedToolbarFilter("deal-advanced", "Advanced filters", dealAdvancedKeys, injected, null);
  expect(JSON.stringify(invalid)).not.toContain("private-injected-id");
  const removed = new URLSearchParams(clearToolbarChips(injected.toString(), chips));
  expect(parseDealFilterGroup(removed, { status: true, stages: [], closeDate: true })).toMatchObject({
    ok: true,
    group: { mode: "all", status: "", stage: "", from: "", to: "" },
  });
  expect(Object.fromEntries(removed)).toEqual({ page: "1" });
});

it("does not create grouped chips whose keys collide with navigation or a simple filter", () => {
  const params = new URLSearchParams("owner=allowed&sort=name&page=2");
  const group = describeGroupedToolbarFilter("bad", "Bad group", ["owner", "sort"], params, "bad");
  const chips = activeToolbarChips(params, filters, undefined, [group]);
  expect(chips.map(({ key }) => key)).toEqual(["owner"]);
  expect(Object.fromEntries(new URLSearchParams(clearToolbarChips(params.toString(), chips)))).toEqual({
    sort: "name",
    page: "1",
  });
});
