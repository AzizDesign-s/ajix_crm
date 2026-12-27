import { expect, it } from "vitest";
import {
  decodeRecordLayout,
  defaultRecordLayout,
  placePinnedRecordColumn,
  recordColumnScope,
} from "@/components/data-table/record-column-visibility-model";

it("keeps sticky headings opt-in and preserves saved density and pinning independently", () => {
  const allowed = new Set(["priority", "status"]);
  const saved = decodeRecordLayout(
    '{"stickyHeader":true,"density":"compact","wrapText":true,"pinnedEnd":"status"}',
    allowed,
  );
  expect(saved).toMatchObject({ stickyHeader: true, density: "compact", wrapText: true, pinnedEnd: "status" });
  expect(placePinnedRecordColumn([{ key: "status" }, { key: "priority" }], allowed, saved.pinnedEnd)).toEqual([
    { key: "priority" },
    { key: "status" },
  ]);
  expect(decodeRecordLayout(JSON.stringify(defaultRecordLayout), allowed)).not.toHaveProperty("stickyHeader");
});

it("does not activate sticky mode from stale, invalid or unscoped preference data", () => {
  const allowed = new Set(["priority"]);
  for (const raw of ["", '["priority"]', '{"stickyHeader":false}', '{"stickyHeader":"true"}']) {
    expect(decodeRecordLayout(raw, allowed)).not.toHaveProperty("stickyHeader");
  }
  const keys = [
    recordColumnScope("leads", "org1", "user1"),
    recordColumnScope("leads", "org2", "user1"),
    recordColumnScope("leads", "org1", "user2"),
    recordColumnScope("contacts", "org1", "user1"),
  ];
  expect(new Set(keys).size).toBe(4);
});
