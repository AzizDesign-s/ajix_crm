import { expect, test } from "vitest";
import {
  optionalColumnIds,
  readHiddenColumnIds,
  recordColumnScope,
} from "@/components/data-table/record-column-visibility-model";

test("preferences do not cross organization, user or list", () => {
  expect(
    new Set([
      recordColumnScope("leads", "org-a", "user-a"),
      recordColumnScope("leads", "org-a", "user-b"),
      recordColumnScope("leads", "org-b", "user-a"),
      recordColumnScope("contacts", "org-a", "user-a"),
    ]).size,
  ).toBe(4);
});

test("restores only authorized optional column IDs and protects controls", () => {
  const allowed = optionalColumnIds([
    { key: "first" },
    { key: "email" },
    { key: "name", type: "link" },
    { key: "actions" },
    { key: "id", required: true },
  ]);
  expect([
    ...readHiddenColumnIds('["first","email","email","actions","name","id","no-longer-allowed"]', allowed),
  ]).toEqual(["email"]);
  expect(readHiddenColumnIds("broken", allowed).size).toBe(0);
  expect(readHiddenColumnIds('{"email":true}', allowed).size).toBe(0);
});
