import { describe, expect, it } from "vitest";
import {
  previousQuotationVersion,
  changedLineGroups,
  changedLinePositions,
  comparisonItemLimit,
} from "@/features/quotations/version-comparison-model";
describe("quotation revision comparison", () => {
  it("selects the greatest visible earlier version, not array order or the latest", () => {
    const rows = [{ version_no: 2 }, { version_no: 1 }, { version_no: 6 }, { version_no: 4 }];
    expect(previousQuotationVersion(rows, 6)).toEqual({ version_no: 4 });
    expect(previousQuotationVersion(rows, 4)).toEqual({ version_no: 2 });
    expect(previousQuotationVersion(rows, 1)).toBeNull();
  });
  it("groups actual line field changes and disregards copied row IDs", () => {
    expect(
      changedLineGroups(
        [{ id: "previous", name: "Item", unit_price: 5, quantity: 2, tax_rate: 5 }],
        [{ id: "selected", name: "Item", unit_price: 6, quantity: 2, tax_rate: 0 }, { name: "New" }],
      ),
    ).toEqual(["price", "tax"]);
    expect(
      changedLineGroups(
        Array.from({ length: comparisonItemLimit + 1 }, () => ({})),
        [],
      ),
    ).toBeNull();
  });
});

it("lists changed positions, distinguishes absent sides and ignores copied IDs", () => {
  expect(
    changedLinePositions(
      [
        { id: "old", name: "A" },
        { name: "B", quantity: 1 },
      ],
      [{ id: "new", name: "A" }, { name: "B", quantity: 2 }, { name: "C" }],
    ),
  ).toEqual([
    { position: 2, kind: "changed", groups: ["quantity"] },
    { position: 3, kind: "onlySelected" },
  ]);
  expect(changedLinePositions([{ name: "A" }], [])).toEqual([{ position: 1, kind: "onlyPrevious" }]);
  expect(changedLinePositions([{ name: "A" }], [{ name: "A" }])).toEqual([]);
  expect(
    changedLinePositions(
      [],
      Array.from({ length: comparisonItemLimit + 1 }, () => ({})),
    ),
  ).toBeNull();
});
