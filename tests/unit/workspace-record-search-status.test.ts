import { describe, expect, it } from "vitest";
import { workspaceRecordSearchStatus } from "@/components/layouts/workspace-record-search-status";

describe("workspace record search feedback", () => {
  it("does not mistake waiting or failed results for an empty search", () => {
    expect(workspaceRecordSearchStatus("", false, null)).toBe("idle");
    expect(workspaceRecordSearchStatus("sample", true, null)).toBe("loading");
    expect(workspaceRecordSearchStatus("sample", false, null)).toBe("failed");
  });
  it("distinguishes a completed empty search from results", () => {
    expect(workspaceRecordSearchStatus("sample", false, { leads: [], help: [] })).toBe("empty");
    expect(workspaceRecordSearchStatus("sample", false, { leads: [], help: [{ label: "Sample article" }] })).toBe(
      "results",
    );
  });
});
