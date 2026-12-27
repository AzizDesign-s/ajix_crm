import { canActOnRecord, canWrite, type WorkspaceContext } from "@/lib/permissions";
export type InboxApproval = {
  decision: string;
  requested_by: string | null;
  version_id: string;
  quotations: {
    id: string;
    owner_id: string | null;
    current_version_id: string | null;
    internal_status: string;
    title: string;
    quote_number: string;
  };
  quotation_versions: { created_by: string | null; submitted_by: string | null };
};

export function canReviewInboxApproval(
  ctx: WorkspaceContext,
  approval: InboxApproval,
  teamOwners: ReadonlySet<string>,
) {
  const q = approval.quotations;
  return (
    canWrite(ctx, "quotations.approve") &&
    approval.decision === "pending" &&
    q.internal_status === "pending_approval" &&
    approval.version_id === q.current_version_id &&
    ![
      q.owner_id,
      approval.requested_by,
      approval.quotation_versions.created_by,
      approval.quotation_versions.submitted_by,
    ].includes(ctx.userId) &&
    canActOnRecord(ctx, "quotations.approve", q.owner_id, Boolean(q.owner_id && teamOwners.has(q.owner_id)))
  );
}
