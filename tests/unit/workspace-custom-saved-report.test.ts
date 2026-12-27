import { expect, it } from "vitest";
import { savedCustomReportHref } from "@/features/reports/workspace-report-range-model";
import { savedReportHref } from "@/features/reports/workspace-saved-report-model";

it("builds a strict local custom link with only the authorized report kind and UTC interval", () => {
  expect(savedCustomReportHref("won_lost", "2025-01-01", "2025-12-31")).toBe(
    "/app/reports?report=won_lost&range=custom&from=2025-01-01&to=2025-12-31",
  );
  expect(savedCustomReportHref("https://example.test", "2025-01-01", "2025-12-31")).toBeNull();
  expect(savedCustomReportHref("pipeline", "2025-01-01", "2025-12-31")).toBeNull();
  expect(savedCustomReportHref("activities", "2025-01-01", "2026-01-01")).toBeNull();
  expect(savedCustomReportHref("activities", "2025-01-01", null)).toBeNull();
  expect(savedReportHref("pipeline", 30)).toBe("/app/reports?report=pipeline&range=30");
});
