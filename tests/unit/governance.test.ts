import { describe, expect, it } from "vitest";
import { governanceFilter, governanceToday, retentionState } from "@/features/platform/governance";
import { governanceCopy } from "@/features/platform/governance-copy";

describe("Data Governance retention", () => {
  it("uses the UTC calendar date", () => {
    expect(governanceToday(new Date("2026-12-18T01:30:00+04:00"))).toBe("2026-12-17");
  });
  it("labels today and past deadlines as reached, without treating them as automatic deletion", () => {
    expect(retentionState("2026-12-17", "2026-12-18")).toBe("due");
    expect(retentionState("2026-12-18", "2026-12-18")).toBe("due");
    expect(retentionState("2026-12-19", "2026-12-18")).toBe("scheduled");
    expect(governanceCopy("en").reviewNote).toContain("not permission to delete");
  });
  it("never treats null, malformed, or impossible dates as due", () => {
    for (const deadline of [null, undefined, "", 0, "2026-02-30", "2026-12-01T00:00:00Z"]) {
      expect(retentionState(deadline, "2026-12-18")).toBe("missing");
    }
  });
  it("allowlists the retention filter and supports repeated query parameters", () => {
    expect(governanceFilter(["scheduled", "due"])).toBe("scheduled");
    expect(governanceFilter("missing")).toBe("missing");
    expect(governanceFilter("invalid")).toBe("all");
    expect(governanceFilter(undefined)).toBe("all");
  });
  it("labels the English and Arabic scope consistently", () => {
    expect(Object.keys(governanceCopy("ar")).sort()).toEqual(Object.keys(governanceCopy("en")).sort());
    expect(governanceCopy("ar").title).not.toEqual(governanceCopy("en").title);
  });
});
