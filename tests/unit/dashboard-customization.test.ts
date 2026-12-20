import { describe, expect, it } from "vitest";
import { hiddenDashboardSections } from "@/features/platform/dashboard-customization-model";

describe("dashboard layout preferences", () => {
  it("keeps the approved default for empty, invalid and non-list storage", () => {
    expect(hiddenDashboardSections("[]")).toEqual([]);
    expect(hiddenDashboardSections("{bad")).toEqual([]);
    expect(hiddenDashboardSections('{"charts":false}')).toEqual([]);
  });
  it("only hides known optional sections; the hero and key metrics cannot be hidden", () => {
    expect(hiddenDashboardSections('["details", "hero", "metrics", "charts", "details"]')).toEqual([
      "charts",
      "details",
    ]);
  });
});
