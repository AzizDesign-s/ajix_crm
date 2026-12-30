import { expect, it } from "vitest";
import {
  reportDateParams,
  reportHasDateRange,
  workspaceReportRange,
} from "@/features/reports/workspace-report-range-model";

const current = new Date("2026-12-22T15:00:00.000Z");
const custom = { range: "custom", from: "2026-02-01", to: "2026-02-01" };

it("uses both inclusive UTC calendar dates, including the DB's last microsecond", () => {
  expect(workspaceReportRange(custom, "won_lost", current)).toMatchObject({
    kind: "custom",
    from: "2026-02-01T00:00:00.000Z",
    to: "2026-02-01T23:59:59.999999Z",
    days: 1,
  });
  expect(
    workspaceReportRange({ range: "custom", from: "2026-01-01", to: "2026-12-31" }, "activities", current)?.days,
  ).toBe(365);
  expect(
    workspaceReportRange({ range: "custom", from: "2026-01-01", to: "2027-01-01" }, "activities", current),
  ).toBeNull();
});

it("fails closed identically for malformed, reversed, incomplete or duplicate dates", () => {
  for (const bad of [
    { ...custom, from: "2026-02-30" },
    { ...custom, from: "2026-02-02" },
    { ...custom, from: undefined },
    { ...custom, to: ["2026-02-01", "2026-02-02"] },
    { ...custom, range: "90" },
  ])
    expect(workspaceReportRange(bad, "won_lost", current)).toBeNull();
  const duplicate = new URLSearchParams("range=custom&from=2026-02-01&to=2026-02-02&to=2026-02-03");
  expect(workspaceReportRange(reportDateParams(duplicate), "won_lost", current)).toBeNull();
  const valid = new URLSearchParams(custom);
  expect(workspaceReportRange(reportDateParams(valid), "won_lost", current)).toEqual(
    workspaceReportRange(custom, "won_lost", current),
  );
});

it("preserves rolling presets, without promising historical ranges for open snapshots", () => {
  expect(workspaceReportRange({ range: "7" }, "leads_by_status", current)).toEqual({
    kind: "rolling",
    from: "2026-12-15T15:00:00.000Z",
    to: current.toISOString(),
    days: 7,
    startDate: "2026-12-15",
    endDate: "2026-12-22",
  });
  // Late in the evening UTC it is already tomorrow in Dubai.
  expect(
    workspaceReportRange({ range: "7" }, "leads_by_status", new Date("2026-12-22T21:00:00Z"), "Asia/Dubai"),
  ).toMatchObject({ startDate: "2026-12-16", endDate: "2026-12-23" });
  expect(workspaceReportRange({}, "leads_by_status", current)?.days).toBe(90);
  for (const report of ["pipeline", "forecast"]) {
    expect(reportHasDateRange(report)).toBe(false);
    expect(workspaceReportRange(custom, report, current)).toBeNull();
  }
});
