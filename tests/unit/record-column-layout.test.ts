import { expect, test } from "vitest";
import {
  arrangeRecordColumns,
  decodeRecordLayout,
  moveRecordColumn,
  optionalColumnIds,
} from "@/components/data-table/record-column-visibility-model";

const columns = [
  { key: "title", type: "link" },
  { key: "status" },
  { key: "actions" },
  { key: "price" },
  { key: "owner" },
];
const allowed = optionalColumnIds(columns);
test("keeps old visibility settings and filters unavailable IDs in all preferences", () => {
  expect(decodeRecordLayout('["price","unknown","actions"]', allowed)).toEqual({
    order: [],
    hidden: ["price"],
    density: "comfortable",
  });
  expect(
    decodeRecordLayout('{"order":["price","title","price"],"hidden":["status"],"density":"huge"}', allowed),
  ).toEqual({ order: ["price"], hidden: ["status"], density: "comfortable" });
  expect(decodeRecordLayout('{"density":"compact"}', allowed).density).toBe("compact");
});

test("moves only optional columns, keeps protected slots, appends new optional columns", () => {
  expect(arrangeRecordColumns(columns, allowed, ["price", "price", "title"]).map((c) => c.key)).toEqual([
    "title",
    "price",
    "actions",
    "status",
    "owner",
  ]);
  expect(moveRecordColumn(["status", "price", "owner"], "price", -1)).toEqual(["price", "status", "owner"]);
  expect(moveRecordColumn(["status", "price"], "status", -1)).toEqual(["status", "price"]);
});
