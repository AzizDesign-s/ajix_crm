import { expect, it } from "vitest";
import { effectiveRecordLayout } from "@/components/data-table/record-column-visibility-model";
const allowed = new Set(["priority", "score"]);

it("prefers browser then personal account then workspace default and then built-in", () => {
  const account = { order: ["priority"], hidden: [], density: "spacious" };
  const workspace = { order: ["score"], hidden: ["score"], density: "compact" };
  expect(effectiveRecordLayout('{"density":"comfortable"}', allowed, { account, workspace })).toMatchObject({
    source: "browser",
    layout: { density: "comfortable" },
  });
  expect(effectiveRecordLayout("", allowed, { account, workspace })).toMatchObject({
    source: "account",
    layout: account,
  });
  expect(effectiveRecordLayout("bad local JSON", allowed, { workspace })).toMatchObject({
    source: "workspace",
    layout: workspace,
  });
  expect(effectiveRecordLayout("", allowed)).toMatchObject({ source: "built-in", layout: { density: "comfortable" } });
});

it("intersects account and organization layouts with current permitted columns", () => {
  const prior = { order: ["financial_secret", "score"], hidden: ["owner_name", "priority"], density: "compact" };
  expect(effectiveRecordLayout("", allowed, { workspace: prior }).layout).toEqual({
    order: ["score"],
    hidden: ["priority"],
    density: "compact",
  });
  expect(effectiveRecordLayout("", allowed, { account: prior }).layout).toEqual({
    order: ["score"],
    hidden: ["priority"],
    density: "compact",
  });
});
