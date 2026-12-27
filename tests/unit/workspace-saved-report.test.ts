import { describe, expect, it } from "vitest";
import { savedReportHref, WORKSPACE_REPORTS } from "@/features/reports/workspace-saved-report-model";
describe("personal report definitions", () => {
  it("builds an allowlisted URL without record filters", () => {
    for (const kind of WORKSPACE_REPORTS)
      expect(savedReportHref(kind, 90)).toBe("/app/reports?report=" + kind + "&range=90");
    expect(savedReportHref("pipeline&owner=other", 90)).toBeNull();
    expect(savedReportHref("pipeline", 31)).toBeNull();
  });
});
