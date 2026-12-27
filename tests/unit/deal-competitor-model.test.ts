import { expect, it } from "vitest";
import { parseDealCompetitorDraft } from "@/features/deals/deal-competitor-model";
it("normalizes distinct names and supports clearing", () => {
  expect(parseDealCompetitorDraft(" A \r\n B \n")).toEqual(["A", "B"]);
  expect(parseDealCompetitorDraft("")).toEqual([]);
});
it("rejects duplicate, overlong, overcount and control characters", () => {
  expect(parseDealCompetitorDraft("A\na")).toBeNull();
  expect(parseDealCompetitorDraft("x".repeat(121))).toBeNull();
  expect(parseDealCompetitorDraft(Array.from({ length: 11 }, (_, i) => "Name" + i).join("\n"))).toBeNull();
  expect(parseDealCompetitorDraft("A\tB")).toBeNull();
});
