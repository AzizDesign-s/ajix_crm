import { expect, test } from "vitest";
import { platformSearchQuery, searchablePlatformSources } from "@/features/platform/platform-record-search";
import type { PlatformAccess } from "@/lib/permissions";

const access = (permissions: string[]) => ({ permissions }) as PlatformAccess;
test("does not expose record sources to unrelated platform roles", () => {
  expect(searchablePlatformSources(access(["audit.read"]))).toEqual([]);
  expect(searchablePlatformSources(access(["billing.read"])).map((x) => x.key)).toEqual(["billing"]);
  expect(searchablePlatformSources(access(["platform.all"])).map((x) => x.key)).toEqual([
    "organizations",
    "packages",
    "billing",
  ]);
});
test("bounds queries and rejects empty, duplicate and wildcard-only input", () => {
  for (const q of [undefined, ["one", "two"], "a", "%%", ",()"]) expect(platformSearchQuery({ q }).pattern).toBe("");
  expect(platformSearchQuery({ q: "شركة" }).pattern).toBe("%شركة%");
  expect(platformSearchQuery({ q: "a".repeat(100) }).input).toHaveLength(80);
  expect(platformSearchQuery({ q: "AB_%" }).pattern).toBe("%AB\\_\\%%");
});
