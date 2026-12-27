import { describe, expect, it } from "vitest";
import { sharedLeadViewHref } from "@/features/leads/shared-lead-view-model";
import { parseLeadAdvancedFilter } from "@/features/leads/advanced-lead-filter-model";
describe("shared workspace Lead view", () => {
  it("applies only the curated filter, revalidated under current field permissions", () => {
    const path = sharedLeadViewHref("high");
    expect(path).toMatch(/^\/app\/leads\?/);
    const url = new URL(path!, "https://example.test");
    expect(Object.fromEntries(url.searchParams)).toEqual({
      view: "active",
      sort: "created_at",
      dir: "desc",
      leadMatch: "all",
      leadPriority: "high",
      page: "1",
    });
    expect(parseLeadAdvancedFilter(url.searchParams, { status: [], priority: true }).ok).toBe(true);
    expect(parseLeadAdvancedFilter(url.searchParams, { status: [], priority: false }).ok).toBe(false);
  });
  it("rejects arbitrary names, URL fragments, query metadata and IDs", () => {
    for (const value of [
      null,
      "low",
      "urgent&owner=me",
      { preset: "urgent", q: "private" },
      "214b783c-7b96-4a8a-9094-72638deff847",
    ])
      expect(sharedLeadViewHref(value)).toBeNull();
  });
});
