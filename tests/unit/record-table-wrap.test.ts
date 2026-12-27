import { expect, it } from "vitest";
import {
  decodeRecordLayout,
  defaultRecordLayout,
  recordDensities,
} from "@/components/data-table/record-column-visibility-model";

const allowed = new Set(["name", "category"]);

it("preserves all supported densities with strictly boolean browser-only wrapping", () => {
  for (const density of recordDensities) {
    expect(decodeRecordLayout(JSON.stringify({ density, wrapText: true }), allowed)).toMatchObject({
      density,
      wrapText: true,
    });
  }
  expect(decodeRecordLayout('{"wrapText":"true"}', allowed)).toEqual(defaultRecordLayout);
  expect(decodeRecordLayout('{"wrapText":false}', allowed)).toEqual(defaultRecordLayout);
});

it("does not restore excluded fields and resets legacy wrapping off by default", () => {
  expect(
    decodeRecordLayout(
      '{"order":["name","restricted"],"hidden":["restricted"],"pinnedEnd":"restricted","wrapText":true}',
      allowed,
    ),
  ).toEqual({ order: ["name"], hidden: [], density: "comfortable", wrapText: true });
  expect(decodeRecordLayout('["category"]', allowed)).toEqual({ ...defaultRecordLayout, hidden: ["category"] });
  expect(decodeRecordLayout(JSON.stringify(defaultRecordLayout), allowed)).toEqual(defaultRecordLayout);
});
