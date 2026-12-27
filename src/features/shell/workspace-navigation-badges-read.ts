import "server-only";
import type { NavGroup } from "@/config/navigation";
import { myDayBounds } from "@/features/activities/my-day";
import { can, canWrite, fieldAccess, type WorkspaceContext } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { dueActivityBadge, pendingApprovalBadge, type NavigationBadges } from "./workspace-navigation-badges-model";

/** Counts are current-member, current-workspace summaries; unavailable or hidden values are omitted. */
export async function readWorkspaceNavigationBadges(ctx: WorkspaceContext, nav: NavGroup[]): Promise<NavigationBadges> {
  const authorized = new Set(nav.flatMap((group) => group.items.map((item) => item.href)));
  const db = await createClient();
  const due = async () => {
    if (
      !authorized.has("/app/my-day") ||
      !can(ctx, "activities.read") ||
      !["id", "owner_id", "status", "due_at"].every((field) => fieldAccess(ctx, "activity", field) !== "hidden")
    )
      return undefined;
    try {
      const { end } = myDayBounds(ctx.organization.timezone);
      const result = await db
        .from("activities")
        .select("id", { head: true, count: "exact" })
        .eq("organization_id", ctx.organization.id)
        .eq("owner_id", ctx.userId)
        .in("status", ["open", "in_progress"])
        .is("deleted_at", null)
        .lt("due_at", end);
      return result.error ? undefined : dueActivityBadge(result.count);
    } catch {
      return undefined;
    }
  };
  const pending = async () => {
    if (!authorized.has("/app/approvals") || !can(ctx, "quotations.read") || !canWrite(ctx, "quotations.approve"))
      return undefined;
    try {
      const result = await db.rpc("workspace_approval_inbox_page", {
        p_org: ctx.organization.id,
        p_view: "pending",
        p_page: 1,
      });
      return result.error ? undefined : pendingApprovalBadge(result.data);
    } catch {
      return undefined;
    }
  };
  const [myDay, approvalInbox] = await Promise.all([due(), pending()]);
  return { myDay, approvalInbox };
}
