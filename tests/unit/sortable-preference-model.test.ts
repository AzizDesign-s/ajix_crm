import { expect, test } from "vitest";
import { reorderPreference } from "@/components/ui/sortable-preference-model";

test("reorders permitted preferences without mutating the source", () => {
  const order = ["first", "second", "third"];
  expect(reorderPreference(order, "first", "third")).toEqual(["second", "third", "first"]);
  expect(reorderPreference(order, "third", "first")).toEqual(["third", "first", "second"]);
  expect(order).toEqual(["first", "second", "third"]);
});
test("never introduces protected or unknown keys", () => {
  expect(reorderPreference(["a", "b"], "protected", "a")).toBeNull();
  expect(reorderPreference(["a", "b"], "a", "protected")).toBeNull();
  expect(reorderPreference(["a", "a"], "a", "a")).toBeNull();
  expect(reorderPreference(["a", "b"], "a", "a")).toBeNull();
});
