import { describe, expect, it } from "vitest";
import {
  dueActivityBadge,
  pendingApprovalBadge,
  navigationBadgeText,
} from "@/features/shell/workspace-navigation-badges-model";
describe("workspace navigation badges", () => {
  it("only presents genuine positive whole counts and preserves exact accessible count", () => {
    for (const value of [null, 0, -1, 1.2, "2", Infinity]) expect(dueActivityBadge(value)).toBeUndefined();
    const badge = dueActivityBadge(102)!;
    expect(badge.count).toBe(102);
    expect(navigationBadgeText(badge, "en")).toBe("99+");
  });
  it("marks a bounded approval page as a lower bound instead of fabricating an exact total", () => {
    const rows = [{ id: "10000000-0000-4000-8000-000000000001" }, { id: "10000000-0000-4000-8000-000000000002" }];
    expect(pendingApprovalBadge({ rows, more: false })).toMatchObject({ count: 2, more: false, label: "badgePending" });
    const badge = pendingApprovalBadge({ rows, more: true })!;
    expect(badge.label).toBe("badgePendingMore");
    expect(navigationBadgeText(badge, "en")).toBe("2+");
    expect(pendingApprovalBadge({ rows: [rows[0], rows[0]], more: false })).toBeUndefined();
    expect(pendingApprovalBadge({ rows: [], more: true })).toBeUndefined();
    expect(pendingApprovalBadge({ rows: [{ id: "invalid" }], more: false })).toBeUndefined();
  });
});
