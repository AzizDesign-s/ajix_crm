import { describe, expect, it } from "vitest";
import {
  subscriptionHistoryPage,
  subscriptionHistoryNavigation,
  workspaceBillingCycle,
  workspaceStorageProgress,
  billingStorageQuota,
  subscriptionHistorySnapshot,
  historyEventKey,
} from "@/features/settings/workspace-subscription-model";
describe("workspace subscription details", () => {
  it("bounds history pages and handles missing or out-of-range result counts", () => {
    expect(subscriptionHistoryPage({ historyPage: "2" })).toEqual({ page: 2, from: 20, to: 39 });
    expect(subscriptionHistoryPage({ historyPage: "-1" }).page).toBe(1);
    expect(subscriptionHistoryPage({ historyPage: "99999" }).page).toBe(10000);
    expect(subscriptionHistoryNavigation(2, 21)).toEqual({ pages: 2, previous: true, next: false, outside: false });
    expect(subscriptionHistoryNavigation(3, 21)?.outside).toBe(true);
    expect(subscriptionHistoryNavigation(1, null)).toBeNull();
  });
  it("does not invent a billing cycle", () => {
    expect(workspaceBillingCycle("monthly")).toBe("monthly");
    expect(workspaceBillingCycle("custom")).toBe("custom");
    expect(workspaceBillingCycle(null)).toBeNull();
    expect(workspaceBillingCycle("weekly")).toBeNull();
  });
  it("reuses the established 80 and 100 percent storage thresholds", () => {
    expect(workspaceStorageProgress({ used: 79, limit: 100 })?.state).toBe("within");
    expect(workspaceStorageProgress({ used: 80, limit: 100 })?.state).toBe("near");
    expect(workspaceStorageProgress({ used: 101, limit: 100 })).toMatchObject({
      remaining: 0,
      used: 101,
      meterValue: 100,
      state: "full",
    });
    expect(workspaceStorageProgress({ used: 0, limit: null })).toBeNull();
    expect(workspaceStorageProgress({ used: -1, limit: 100 })).toBeNull();
  });
});

it("uses only validated restricted billing storage figures", () => {
  expect(billingStorageQuota(1048576, 2)).toEqual({ used: 1048576, limit: 2097152 });
  expect(billingStorageQuota(0, null)).toEqual({ used: 0, limit: null });
  expect(billingStorageQuota(0, undefined)).toBeNull();
  expect(billingStorageQuota(-1, 1)).toBeNull();
});

it("validates the history projection and maps known subscription events", () => {
  const row = {
    id: "00000000-0000-4000-8000-000000000001",
    event: "renew",
    to_status: "active",
    created_at: "2026-12-24T00:00:00Z",
  };
  expect(subscriptionHistorySnapshot.parse({ total: 1, rows: [{ ...row, internal_note: "not shown" }] })).toEqual({
    total: 1,
    rows: [row],
  });
  expect(subscriptionHistorySnapshot.safeParse({ total: -1, rows: [] }).success).toBe(false);
  expect(historyEventKey("renew")).toBe("renew");
  expect(historyEventKey("unrecognized")).toBeNull();
});
