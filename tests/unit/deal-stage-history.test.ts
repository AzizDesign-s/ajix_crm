import { describe, expect, it } from "vitest";
import {
  dealStageHistoryTarget,
  dealStageHistorySnapshot,
  DEAL_STAGE_HISTORY_LIMIT,
} from "@/features/deals/deal-stage-history-model";
import type { WorkspaceContext } from "@/lib/permissions";
const id = "11111111-1111-4111-8111-111111111111";
const org = "22222222-2222-4222-8222-222222222222";
const ctx = {
  organization: { id: org },
  role: { is_superuser: false },
  accessLevel: "read",
  modules: ["deals"],
  permissions: { "deals.read": "own" },
  fieldPermissions: [],
} as unknown as WorkspaceContext;
describe("deal stage history", () => {
  it("requires current authorized deal and visible stage/time dependencies", () => {
    expect(dealStageHistoryTarget(ctx, id)).toEqual({ organizationId: org, id });
    expect(dealStageHistoryTarget(ctx, "unknown")).toBeNull();
    expect(dealStageHistoryTarget({ ...ctx, permissions: {} }, id)).toBeNull();
    for (const field of ["id", "pipeline_id", "stage_id", "status", "updated_at"]) {
      expect(
        dealStageHistoryTarget({ ...ctx, fieldPermissions: [{ entity: "deal", field, access: "hidden" }] }, id),
      ).toBeNull();
    }
  });
  it("keeps actual transitions only, distinguishes initial stage and limit", () => {
    const event = {
      id,
      from_stage_id: null,
      to_stage_id: org,
      to_status: "open",
      changed_by: null,
      changed_at: "2026-12-25T10:00:00+00:00",
    };
    expect(dealStageHistorySnapshot([])).toEqual({ rows: [], limited: false });
    expect(dealStageHistorySnapshot([event])).toEqual({ rows: [event], limited: false });
    expect(dealStageHistorySnapshot(Array(DEAL_STAGE_HISTORY_LIMIT + 1).fill(event))?.limited).toBe(true);
    expect(dealStageHistorySnapshot([{ ...event, to_status: "unknown" }])).toBeNull();
  });
});
