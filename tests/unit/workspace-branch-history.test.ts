import { expect, it } from "vitest";
import type { WorkspaceContext } from "@/lib/permissions";
import {
  branchHistoryOrganization,
  branchHistorySnapshot,
  BRANCH_HISTORY_LIMIT,
} from "@/features/branches/workspace-branch-history-model";

const org = "10000000-0000-4000-8000-000000000001";
const ctx = {
  organization: { id: org },
  role: { is_superuser: false },
  accessLevel: "read",
  modules: ["team"],
  permissions: { "team.read": "all", "audit.read": "all" },
} as unknown as WorkspaceContext;

it("requires current all-org team read and audit permission", () => {
  expect(branchHistoryOrganization(ctx)).toBe(org);
  expect(branchHistoryOrganization({ ...ctx, permissions: { "team.read": "own", "audit.read": "all" } })).toBeNull();
  expect(branchHistoryOrganization({ ...ctx, permissions: { "team.read": "all" } })).toBeNull();
  expect(branchHistoryOrganization({ ...ctx, accessLevel: "none" })).toBeNull();
});
const row = {
  id: "10000000-0000-4000-8000-000000000002",
  entity_id: "10000000-0000-4000-8000-000000000003",
  action: "workspace.branch_saved",
  actor_type: "user",
  created_at: "2026-12-26T10:00:00+00:00",
};
it("shows only bounded branch metadata and never passes raw changed values", () => {
  const snapshot = branchHistorySnapshot(
    Array.from({ length: BRANCH_HISTORY_LIMIT + 1 }, () => ({
      ...row,
      changes: { address: "private" },
      actor_id: org,
    })),
  );
  expect(snapshot?.limited).toBe(true);
  expect(snapshot?.rows).toHaveLength(BRANCH_HISTORY_LIMIT);
  expect(snapshot?.rows[0]).toEqual(row);
  expect(branchHistorySnapshot([{ ...row, action: "workspace.member_branch_changed" }])).toBeNull();
  expect(branchHistorySnapshot([{ ...row, entity_id: null }])).toBeNull();
});
