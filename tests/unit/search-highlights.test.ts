import { expect, it } from "vitest";
import { highlightSearchParts } from "@/components/layouts/search-highlights";
it("highlights actual literal matches without constructing HTML", () => {
  expect(highlightSearchParts("Lead LEAD", "lead")).toEqual([
    { text: "Lead", matched: true },
    { text: " ", matched: false },
    { text: "LEAD", matched: true },
  ]);
  expect(highlightSearchParts("a [12] b", "[12]")).toEqual([
    { text: "a ", matched: false },
    { text: "[12]", matched: true },
    { text: " b", matched: false },
  ]);
  expect(highlightSearchParts("text", ".*")).toEqual([{ text: "text", matched: false }]);
  expect(highlightSearchParts("text", " ")).toEqual([{ text: "text", matched: false }]);
});
