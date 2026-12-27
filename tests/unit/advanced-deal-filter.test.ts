import { expect, it } from "vitest";
import {
  dealAdvancedExpression,
  hasDealFilterGroup,
  parseDealFilterGroup,
  setDealFilterGroup,
  validDealCloseRange,
} from "@/features/deals/advanced-deal-filter-model";

const stage = "00000000-0000-4000-8000-000000000001";
const rules = { status: true, stages: [stage], closeDate: true };
const groupQuery = new URLSearchParams({
  dealMatch: "any",
  dealStatus: "open",
  dealStage: stage,
  dealCloseFrom: "2026-01-01",
  dealCloseTo: "2026-01-31",
});

it("keeps expected close dates together under OR and search outside the group", () => {
  const result = parseDealFilterGroup(groupQuery, rules);
  expect(result.ok && dealAdvancedExpression(result.group, "name.ilike.%Dune%")).toBe(
    "and(or(status.eq.open,stage_id.eq." +
      stage +
      ",and(expected_close_date.gte.2026-01-01,expected_close_date.lte.2026-01-31)),or(name.ilike.%Dune%))",
  );
  const all = new URLSearchParams(groupQuery);
  all.set("dealMatch", "all");
  const valid = parseDealFilterGroup(all, rules);
  expect(valid.ok && dealAdvancedExpression(valid.group)).toContain("and(status.eq.open");
});

it("fails closed on foreign, forbidden and malformed conditions", () => {
  expect(parseDealFilterGroup(groupQuery, { ...rules, stages: [] }).ok).toBe(false);
  expect(parseDealFilterGroup(groupQuery, { ...rules, closeDate: false }).ok).toBe(false);
  expect(parseDealFilterGroup(groupQuery, { ...rules, status: false }).ok).toBe(false);
  const alternate = new URLSearchParams(groupQuery);
  alternate.append("dealStage", stage);
  expect(parseDealFilterGroup(alternate, rules).ok).toBe(false);
  alternate.delete("dealStage");
  alternate.set("dealStatus", "won),deleted_at.is.null");
  expect(parseDealFilterGroup(alternate, rules).ok).toBe(false);
  expect(validDealCloseRange("2026-02-30", "2026-04-01")).toBe(false);
  expect(validDealCloseRange("2026-01-01", "2026-12-31")).toBe(true);
  expect(validDealCloseRange("2026-01-01", "2027-01-01")).toBe(false);
});

it("passes the same parsed filter through list and export without overriding basic filters", () => {
  const expected = parseDealFilterGroup(groupQuery, rules);
  if (!expected.ok) throw new Error("fixture must parse");
  const list = setDealFilterGroup("status=won&owner=me&q=Dune&dir=desc&page=9", expected.group);
  const exportQuery = new URLSearchParams(JSON.parse(JSON.stringify({ filters: list })).filters);
  expect(parseDealFilterGroup(exportQuery, rules)).toEqual(expected);
  const cleared = setDealFilterGroup(list);
  expect(cleared).toBe("status=won&owner=me&q=Dune&dir=desc&page=1");
  expect(hasDealFilterGroup(new URLSearchParams(cleared))).toBe(false);
});
