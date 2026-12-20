import { expect, it } from "vitest";
import { workspaceUsageHistory } from "@/features/platform/workspace-usage-history-model";
it("keeps measured zero distinct from absent days or unavailable reports", () => {
  const workspace = "QA";
  expect(workspaceUsageHistory.parse({ workspace, rows: [] }).rows).toEqual([]);
  expect(workspaceUsageHistory.safeParse(null).success).toBe(false);
  const row = { day_utc: "2026-12-19", active_seats: 0, storage_bytes: 0 };
  expect(workspaceUsageHistory.parse({ workspace, rows: [row] }).rows).toEqual([row]);
  expect(workspaceUsageHistory.safeParse({ workspace, rows: Array(31).fill(row) }).success).toBe(false);
});
