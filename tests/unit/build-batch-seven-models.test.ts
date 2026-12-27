import { describe, expect, it } from "vitest";
import {
  navigationOrderKey,
  orderNavigation,
  readNavigationOrder,
} from "@/components/layouts/workspace-navigation-order";
import { favoriteKey } from "@/components/layouts/workspace-favorites-model";
import type { NavGroup } from "@/config/navigation";
import { bulkShortfall } from "@/features/records/bulk-result";
import { isResettablePreference } from "@/lib/browser-preference-reset";
import { parseFormats, serializeFormats, styledLocale } from "@/lib/format-preferences";
import { formatCurrency, formatDate, formatDateTime, formatNumber } from "@/lib/utils";

const at = "2026-03-05T22:30:00Z";
const style = (locale: string, raw: string) => styledLocale(locale, parseFormats(raw));

describe("personal formats", () => {
  it("ignores unknown values and leaves the default output unchanged", () => {
    expect(serializeFormats(parseFormats("iso.nope.dot.extra"))).toBe("iso.auto.dot");
    expect(style("en", "bad")).toBe("en");
    expect(formatDate(at, style("en", ""), "UTC")).toBe(formatDate(at, "en", "UTC"));
  });
  it("formats dates in the workspace timezone", () => {
    expect(formatDate(at, style("en", "iso"), "Asia/Dubai")).toBe("2026-03-06");
    expect(formatDate("2026-03-05", style("ar", "dmy"), "Asia/Dubai")).toBe("05/03/2026");
    expect(formatDate(at, style("en", "mdy"), "UTC")).toBe("03/05/2026");
    expect(formatDateTime(at, style("en", "iso.h24"), "UTC")).toBe("2026-03-05, 22:30");
    expect(formatDateTime(at, style("en", "auto.h12"), "UTC")).toMatch(/10:30/);
    expect(formatDateTime(null, style("en", "iso.h24"))).toBe("—");
    expect(formatDateTime("nonsense", style("en", "iso.h24"))).toBe("—");
  });
  it("keeps explicitly requested date parts", () => {
    expect(formatDate(at, style("en", "iso"), "UTC", { month: "long" })).toBe("March");
  });
  it("changes separators without touching the value", () => {
    expect(formatNumber(1234567.5, style("en", "auto.auto.dot"))).toBe("1.234.567,5");
    expect(formatNumber(-1234.5, style("en", "auto.auto.space"))).toBe("-1\u00a0234.5");
    expect(formatCurrency(1234.5, "AED", style("en", "auto.auto.dot"))).toContain("1.234,50");
  });
});

describe("sidebar order", () => {
  const nav = ["a", "b", "c"].map((key) => ({ key, labelKey: key, items: [] })) as unknown as NavGroup[];
  it("applies a saved order and never hides or invents a section", () => {
    expect(readNavigationOrder('["c","x","c"]', nav)).toEqual(["c", "a", "b"]);
    expect(orderNavigation(nav, "not json")).toEqual(nav);
    expect(orderNavigation(nav, '["b"]').map((group) => group.key)).toEqual(["b", "a", "c"]);
  });
  it("uses its own storage key", () => {
    expect(navigationOrderKey(favoriteKey("u", "o"))).not.toBe(favoriteKey("u", "o"));
    expect(isResettablePreference(navigationOrderKey(favoriteKey("u", "o")))).toBe(true);
  });
});

describe("preference reset", () => {
  it("keeps drafts and saved views", () => {
    expect(
      ["theme", "ajix-ui", "ajix-appearance-motion", "ajix-workspace-dashboard:v1:o:u"].every(isResettablePreference),
    ).toBe(true);
    expect(
      ["ajix-draft:lead", "ajix-dashboard-presets:v1:x", "ajix-workspace-named-views:v1:x", "sb-auth"].some(
        isResettablePreference,
      ),
    ).toBe(false);
  });
});

describe("bulk results", () => {
  it("reports only records that were really skipped", () => {
    expect(bulkShortfall({ requested: 3, updated: 1, unchanged: 1 })).toEqual({ requested: 3, updated: 1, skipped: 1 });
    expect(bulkShortfall({ requested: 2, updated: 2 })).toBeNull();
    expect(bulkShortfall(undefined)).toBeNull();
  });
});
