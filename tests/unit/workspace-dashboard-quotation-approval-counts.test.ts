import { describe, expect, it } from "vitest";
import { dashboardQuotationApprovalCounts } from "@/features/dashboard/workspace-dashboard-quotation-approval-counts";
describe("current quotation internal approval metrics", () => {
  it("keeps true zero and separate internal statuses", () => {
    expect(dashboardQuotationApprovalCounts({ approved: 5, rejected: 0, changes_requested: 2, accepted: 30 })).toEqual([
      { key: "approved", value: 5 },
      { key: "rejected", value: 0 },
      { key: "changes_requested", value: 2 },
    ]);
  });
  it("omits unavailable and invalid counts", () => {
    expect(dashboardQuotationApprovalCounts(null)).toEqual([]);
    expect(dashboardQuotationApprovalCounts({ approved: -1, rejected: "0", changes_requested: 1.2 })).toEqual([]);
  });
});
