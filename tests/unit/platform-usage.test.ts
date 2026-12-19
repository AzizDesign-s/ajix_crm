import { describe, expect, it } from "vitest";
import { quotaProgress, usageHistory, usageListParams, usageReport } from "@/features/platform/platform-usage";

describe("platform usage limits", () => {
  it("distinguishes an unconfigured quota from entirely unused capacity", () => {
    expect(quotaProgress(0, null)).toBeNull();
    expect(quotaProgress(0, 10)).toEqual({ ratio: 0, meterValue: 0, state: "within" });
  });

  it("marks exact warning thresholds and caps only the meter when over quota", () => {
    expect(quotaProgress(799, 1000)?.state).toBe("within");
    expect(quotaProgress(800, 1000)?.state).toBe("near");
    expect(quotaProgress(10, 10)?.state).toBe("full");
    expect(quotaProgress(12, 10)).toEqual({ ratio: 1.2, meterValue: 10, state: "full" });
  });

  it("accepts allowlisted filters and keeps reports consistent with one-based pagination", () => {
    expect(usageListParams({ status: "near", page: "2", size: "10", q: "  cedar  " })).toMatchObject({
      q: "cedar",
      status: "near",
      from: 10,
      pageSize: 10,
    });
    expect(usageListParams({ status: "over" }).status).toBeUndefined();
  });

  it("does not reinterpret malformed quota data as an empty report", () => {
    const snapshot = { total: 0, measured_at: "2026-12-18T13:10:00.45678+00:00", rows: [] };
    expect(usageReport.safeParse(snapshot).success).toBe(true);
    expect(usageReport.safeParse({ ...snapshot, rows: null }).success).toBe(false);
    expect(usageReport.safeParse({ ...snapshot, measured_at: "unknown" }).success).toBe(false);
  });
  it("keeps missing days absent and refuses an unbounded history", () => {
    const sample = { day_utc: "2026-12-18", workspaces: 1, active_seats: 0, storage_bytes: 10 };
    expect(usageHistory.parse([])).toEqual([]);
    expect(usageHistory.parse([sample])).toEqual([sample]);
    expect(usageHistory.safeParse(Array(31).fill(sample)).success).toBe(false);
  });
});
