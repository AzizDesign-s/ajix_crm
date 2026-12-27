import { describe, expect, it } from "vitest";
import { canReviewInboxApproval, type InboxApproval } from "@/features/quotations/approval-inbox";
import type { WorkspaceContext } from "@/lib/permissions";
const base = {
  userId: "me",
  role: { is_superuser: false },
  accessLevel: "write",
  modules: ["quotations"],
  permissions: { "quotations.approve": "team" },
} as unknown as WorkspaceContext;
const approval: InboxApproval = {
  decision: "pending",
  requested_by: "submitter",
  version_id: "v1",
  quotations: {
    id: "q",
    owner_id: "peer",
    current_version_id: "v1",
    internal_status: "pending_approval",
    title: "Quote",
    quote_number: "1",
  },
  quotation_versions: { created_by: "author", submitted_by: "submitter" },
};
describe("approval inbox visibility", () => {
  it("requires writable approval access and verified team or all scope", () => {
    expect(canReviewInboxApproval(base, approval, new Set(["peer"]))).toBe(true);
    expect(canReviewInboxApproval(base, approval, new Set())).toBe(false);
    expect(canReviewInboxApproval({ ...base, accessLevel: "read" }, approval, new Set(["peer"]))).toBe(false);
  });
  it("excludes own preparation and stale revisions", () => {
    expect(canReviewInboxApproval(base, { ...approval, requested_by: "me" }, new Set(["peer"]))).toBe(false);
    expect(canReviewInboxApproval(base, { ...approval, version_id: "old" }, new Set(["peer"]))).toBe(false);
  });
});
