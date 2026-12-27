import { canActOnRecord, canWrite, fieldAccess, type WorkspaceContext } from "@/lib/permissions";

/** Usability gate only: the server action and current database RLS still authorize the mutation. */
export function relatedActivityStatusAccess(
  ctx: WorkspaceContext,
  owner: string | null,
  teamOwners: ReadonlySet<string>,
) {
  return (
    canWrite(ctx, "activities.update") &&
    fieldAccess(ctx, "activity", "status") === "edit" &&
    canActOnRecord(ctx, "activities.update", owner, owner !== null && teamOwners.has(owner))
  );
}
