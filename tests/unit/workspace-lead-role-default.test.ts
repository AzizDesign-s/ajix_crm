import { expect, it } from "vitest";
import { effectiveRecordLayout } from "@/components/data-table/record-column-visibility-model";
it("uses a role layout after browser and personal account, before the existing workspace default", () => {
  const allowed = new Set(["priority", "score"]);
  const role = { order: ["score", "skipped"], hidden: ["priority", "forbidden"], density: "compact" };
  const workspace = { order: [], hidden: [], density: "comfortable" };
  const account = { order: [], hidden: [], density: "spacious" };
  expect(effectiveRecordLayout('{"density":"comfortable"}', allowed, { role, workspace, account }).source).toBe(
    "browser",
  );
  expect(effectiveRecordLayout("", allowed, { role, workspace, account }).source).toBe("account");
  expect(effectiveRecordLayout("", allowed, { role, workspace })).toEqual({
    source: "role",
    layout: { order: ["score"], hidden: ["priority"], density: "compact" },
  });
  expect(effectiveRecordLayout("", allowed, { workspace }).source).toBe("workspace");
});
