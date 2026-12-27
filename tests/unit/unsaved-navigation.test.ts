import { expect, test } from "vitest";
import { unsavedNavigationTarget } from "@/components/forms/unsaved-navigation-model";
const from = "https://crm.example.test/en/app/leads/new?source=a";
test("intercepts same-origin route changes and preserves safe query/hash", () => {
  expect(unsavedNavigationTarget(from, "/en/app/deals?q=1#board")).toBe("/en/app/deals?q=1#board");
  expect(unsavedNavigationTarget(from, "?source=b")).toBe("/en/app/leads/new?source=b");
  expect(unsavedNavigationTarget(from, "#details")).toBeNull();
});
test("does not intercept external, modified, downloaded, new-window or unsafe links", () => {
  for (const href of [
    "https://other.example.test/a",
    "mailto:test@example.test",
    "javascript:alert(1)",
    "https://crm.example.test//other.example.test/a",
  ])
    expect(unsavedNavigationTarget(from, href)).toBeNull();
  for (const options of [{ modified: true }, { download: true }, { target: "_blank" }, { button: 1 }])
    expect(unsavedNavigationTarget(from, "/en/app/deals", options)).toBeNull();
});
