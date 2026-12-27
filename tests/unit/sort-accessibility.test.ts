import { expect, test } from "vitest";
import { tableSortLabel, tableSortState } from "@/components/data-table/sort-accessibility";

test("announces direction only for the currently sorted column", () => {
  expect(tableSortState("asc")).toBe("ascending");
  expect(tableSortState("desc")).toBe("descending");
  expect(tableSortState()).toBeUndefined();
});

test("keeps the visible column name in the localized sort action", () => {
  expect(tableSortLabel("Name", "en")).toBe("Name: sort");
  expect(tableSortLabel("الاسم", "ar")).toBe("الاسم: ترتيب");
});
