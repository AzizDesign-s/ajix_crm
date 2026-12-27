import { describe, expect, it } from "vitest";
import {
  decodeRecordLayout,
  optionalColumnIds,
  placePinnedRecordColumn,
} from "@/components/data-table/record-column-visibility-model";

const columns = [
  { key: "title", type: "link" },
  { key: "owner" },
  { key: "essential", required: true },
  { key: "status" },
  { key: "actions" },
];
const optional = optionalColumnIds(columns);
const keys = (list: typeof columns) => list.map((column) => column.key);

describe("workspace record column freezing", () => {
  it("moves only the requested data column into the last optional slot without moving protected columns", () => {
    expect(keys(placePinnedRecordColumn(columns, optional, "owner"))).toEqual([
      "title",
      "status",
      "essential",
      "owner",
      "actions",
    ]);
    expect(keys(placePinnedRecordColumn(columns, optional, "actions"))).toEqual(keys(columns));
    expect(keys(placePinnedRecordColumn(columns, optional, "title"))).toEqual(keys(columns));
    expect(keys(placePinnedRecordColumn(columns, optional, "missing"))).toEqual(keys(columns));
  });

  it("retains an allowed visible pin and rejects a protected or hidden pin", () => {
    expect(decodeRecordLayout('{"pinnedEnd":"owner"}', optional).pinnedEnd).toBe("owner");
    expect(decodeRecordLayout('{"pinnedEnd":"owner","hidden":["owner"]}', optional).pinnedEnd).toBeUndefined();
    expect(decodeRecordLayout('{"pinnedEnd":"actions"}', optional).pinnedEnd).toBeUndefined();
  });

  it("preserves both legacy layout formats without silently freezing a column", () => {
    expect(decodeRecordLayout('["status"]', optional)).toEqual({
      order: [],
      hidden: ["status"],
      density: "comfortable",
    });
    expect(decodeRecordLayout('{"order":["status","owner"],"density":"compact","hidden":[]}', optional)).toEqual({
      order: ["status", "owner"],
      hidden: [],
      density: "compact",
    });
  });
});

it("supports a logical leading pin while keeping required slots and only one pin", () => {
  expect(keys(placePinnedRecordColumn(columns, optional, "status", "start"))).toEqual([
    "title",
    "status",
    "essential",
    "owner",
    "actions",
  ]);
  expect(keys(placePinnedRecordColumn(columns, optional, "actions", "start"))).toEqual(keys(columns));
  expect(decodeRecordLayout('{"pinnedStart":"owner"}', optional).pinnedStart).toBe("owner");
  expect(decodeRecordLayout('{"pinnedStart":"owner","hidden":["owner"]}', optional).pinnedStart).toBeUndefined();
  expect(decodeRecordLayout('{"pinnedStart":"title"}', optional).pinnedStart).toBeUndefined();
  expect(decodeRecordLayout('{"pinnedStart":"owner","pinnedEnd":"status"}', optional)).toEqual({
    order: [],
    hidden: [],
    pinnedEnd: "status",
    density: "comfortable",
  });
});
