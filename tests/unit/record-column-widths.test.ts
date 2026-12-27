import { expect, it } from "vitest";
import {
  clampRecordWidth,
  decodeRecordWidths,
  maxRecordWidth,
  minRecordWidth,
  recordResizeKey,
} from "@/components/data-table/record-column-widths-model";
import { recordColumnScope } from "@/components/data-table/record-column-visibility-model";

it("clamps malformed preference widths and discards columns removed by policy", () => {
  const allowed = new Set(["name", "state", "price", "code"]);
  const json = '{"name":25,"state":1200,"price":"200","secret_field":200,"code":157.8,"__proto__":210}';
  expect(Array.from(decodeRecordWidths(json, allowed))).toEqual([
    ["name", minRecordWidth],
    ["state", maxRecordWidth],
    ["code", 158],
  ]);
  expect(decodeRecordWidths("[100,200]", allowed).size).toBe(0);
  expect(decodeRecordWidths("broken", allowed).size).toBe(0);
  expect(decodeRecordWidths(" ".repeat(8193), allowed).size).toBe(0);
  expect(clampRecordWidth(301.1)).toBe(301);
});

it("moves the trailing separator logically in LTR and RTL and offers keyboard bounds", () => {
  expect(recordResizeKey("ArrowRight", 160, false, false)).toBe(168);
  expect(recordResizeKey("ArrowRight", 160, true, false)).toBe(152);
  expect(recordResizeKey("ArrowLeft", 160, true, true)).toBe(192);
  expect(recordResizeKey("ArrowLeft", minRecordWidth, false, false)).toBe(minRecordWidth);
  expect(recordResizeKey("Home", 160, true, false)).toBe(minRecordWidth);
  expect(recordResizeKey("End", 160, false, false)).toBe(maxRecordWidth);
  expect(recordResizeKey("Tab", 160, false, false)).toBeUndefined();
});

it("uses distinct existing column preference scopes for users, tenants and table entities", () => {
  expect(
    new Set([
      recordColumnScope("leads", "org-a", "user-a"),
      recordColumnScope("leads", "org-b", "user-a"),
      recordColumnScope("leads", "org-a", "user-b"),
      recordColumnScope("contacts", "org-a", "user-a"),
    ]).size,
  ).toBe(4);
});
