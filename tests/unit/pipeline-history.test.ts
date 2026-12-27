import { expect, it } from "vitest";
import {
  pipelineHistorySnapshot,
  pipelineHistoryTarget,
  PIPELINE_HISTORY_LIMIT,
} from "@/features/deals/pipeline-history-model";
import type { WorkspaceContext } from "@/lib/permissions";
const org = "10000000-0000-4000-8000-000000000001",
  pipe = "10000000-0000-4000-8000-000000000002",
  deal = "10000000-0000-4000-8000-000000000003",
  stage = "10000000-0000-4000-8000-000000000004";
const ctx = {
  organization: { id: org },
  role: { is_superuser: false },
  accessLevel: "read",
  modules: ["deals"],
  permissions: { "deals.read": "own" },
  fieldPermissions: [],
} as unknown as WorkspaceContext;
it("requires existing deal-history field and current name visibility", () => {
  expect(pipelineHistoryTarget(ctx, pipe)).toEqual({ organizationId: org, id: pipe });
  expect(
    pipelineHistoryTarget({ ...ctx, fieldPermissions: [{ entity: "deal", field: "name", access: "hidden" }] }, pipe),
  ).toBeNull();
  expect(
    pipelineHistoryTarget(
      { ...ctx, fieldPermissions: [{ entity: "deal", field: "stage_id", access: "hidden" }] },
      pipe,
    ),
  ).toBeNull();
  expect(pipelineHistoryTarget({ ...ctx, permissions: {} }, pipe)).toBeNull();
});
it("rejects mismatched pipeline or parent and bounds metadata", () => {
  const row = {
    id: "10000000-0000-4000-8000-000000000005",
    deal_id: deal,
    from_stage_id: null,
    to_stage_id: stage,
    to_status: "open",
    changed_at: "2026-12-26T10:00:00Z",
    deals: { id: deal, name: "Current Deal", pipeline_id: pipe, deleted_at: null },
  };
  const snapshot = pipelineHistorySnapshot(
    Array.from({ length: PIPELINE_HISTORY_LIMIT + 1 }, () => row),
    pipe,
  );
  expect(snapshot?.limited).toBe(true);
  expect(snapshot?.rows).toHaveLength(PIPELINE_HISTORY_LIMIT);
  expect(pipelineHistorySnapshot([{ ...row, deals: { ...row.deals, pipeline_id: org } }], pipe)).toBeNull();
  expect(pipelineHistorySnapshot([{ ...row, deals: { ...row.deals, id: org } }], pipe)).toBeNull();
  expect(
    pipelineHistorySnapshot([{ ...row, deals: { ...row.deals, deleted_at: "2026-12-26T10:00:00Z" } }], pipe),
  ).toBeNull();
});
