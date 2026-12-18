import { describe, expect, it } from "vitest";
import { reorderOptimusColumns, resolveOptimusColumns } from "@/components/platform/optimus-table-model";

const columns = [{ key: "name", required: true }, { key: "status" }, { key: "date" }];

describe("Optimus table column state", () => {
  it("retains a visible pinned column and rejects hidden or stale pins", () => {
    expect(resolveOptimusColumns(columns, JSON.stringify({ pinned: "date" })).pinned).toBe("date");
    expect(resolveOptimusColumns(columns, JSON.stringify({ pinned: "date", hidden: ["date"] })).pinned).toBeNull();
    expect(resolveOptimusColumns(columns, JSON.stringify({ pinned: "removed" })).pinned).toBeNull();
  });
  it("sanitizes stale or tampered preferences and preserves required columns", () => {
    const result = resolveOptimusColumns(
      columns,
      JSON.stringify({ order: ["date", "removed", "date"], hidden: ["name", "removed", "status"] }),
    );
    expect(result.order).toEqual(["date", "name", "status"]);
    expect([...result.hidden]).toEqual(["status"]);
  });
  it("retains at least one column and recovers from invalid storage", () => {
    expect(resolveOptimusColumns(columns, "broken").order).toEqual(["name", "status", "date"]);
    expect(resolveOptimusColumns(columns, "broken").hidden.size).toBe(0);
    expect([
      ...resolveOptimusColumns([{ key: "first" }, { key: "second" }], JSON.stringify({ hidden: ["first", "second"] }))
        .hidden,
    ]).toEqual(["second"]);
  });

  it("moves a dragged column to the dropped position in either direction", () => {
    expect(reorderOptimusColumns(["name", "status", "date"], "name", "date")).toEqual(["status", "date", "name"]);
    expect(reorderOptimusColumns(["name", "status", "date"], "date", "name")).toEqual(["date", "name", "status"]);
    expect(reorderOptimusColumns(["name", "status"], "name", "unknown")).toBeNull();
  });
});
