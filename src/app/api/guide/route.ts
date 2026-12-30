import { authorizedWorkspaceNavigation } from "@/config/navigation";
import { myDayBounds } from "@/features/activities/my-day";
import type { GuideBrief, GuideFact } from "@/features/guide/guide-model";
import { getPlatformInbox } from "@/features/platform/notification-preferences-read";
import { readWorkspaceInboxDisplay } from "@/features/shell/workspace-inbox-display-read";
import { readWorkspaceNavigationBadges } from "@/features/shell/workspace-navigation-badges-read";
import { authorizeWorkspaceNotificationLinks } from "@/features/shell/workspace-notification-links";
import { decidePlatformAccess } from "@/lib/auth/platform-decision";
import { getAccessSummary } from "@/lib/auth/session";
import { resolveWorkspace } from "@/lib/auth/workspace";
import { jsonError, jsonOk, requestIdOf } from "@/lib/http";
import { can, canPlatform, fieldAccess, type PlatformAccess, type WorkspaceContext } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";

type Counted = { count: number | null; error: unknown };
const fact = (kind: GuideFact["kind"], result: Counted, href: string): GuideFact[] =>
  !result.error && result.count ? [{ kind, count: result.count, href }] : [];

/** Every count is read with the caller's own session, so the database decides what each person can be told. */
async function workspaceBrief(ctx: WorkspaceContext): Promise<GuideBrief> {
  const db = await createClient();
  const org = ctx.organization.id;
  const notice = async () => {
    const preference = await readWorkspaceInboxDisplay(org);
    let query = db
      .from("notifications")
      .select("title, link", { count: "exact" })
      .eq("user_id", ctx.userId)
      .eq("organization_id", org)
      .is("read_at", null);
    if (preference.excludedTypes) query = query.not("type", "in", preference.excludedTypes);
    const { data, count, error } = await query.order("created_at", { ascending: false }).order("id").limit(1);
    if (error || !data || !count) return { unread: 0, facts: [] as GuideFact[] };
    const [latest] = await authorizeWorkspaceNotificationLinks(ctx, data);
    return {
      unread: count,
      facts: [
        { kind: "notice", count, text: latest?.title?.slice(0, 300), href: latest?.link ?? "/app/notifications" },
      ] as GuideFact[],
    };
  };
  const leads = async (): Promise<GuideFact[]> => {
    if (!can(ctx, "leads.read") || !["id", "created_at"].every((f) => fieldAccess(ctx, "lead", f) !== "hidden"))
      return [];
    const { start } = myDayBounds(ctx.organization.timezone);
    return fact(
      "leads",
      await db
        .from("leads")
        .select("id", { count: "exact", head: true })
        .eq("organization_id", org)
        .is("deleted_at", null)
        .is("archived_at", null)
        .gte("created_at", start),
      "/app/leads",
    );
  };
  const nextTask = async () => {
    if (
      !can(ctx, "activities.read") ||
      !["subject", "due_at", "status", "owner_id"].every((f) => fieldAccess(ctx, "activity", f) !== "hidden")
    )
      return undefined;
    const { data } = await db
      .from("activities")
      .select("id, subject")
      .eq("organization_id", org)
      .eq("owner_id", ctx.userId)
      .in("status", ["open", "in_progress"])
      .is("deleted_at", null)
      .lt("due_at", myDayBounds(ctx.organization.timezone).end)
      .order("due_at")
      .order("id")
      .limit(1);
    const row = data?.[0];
    return row ? { text: String(row.subject).slice(0, 300), href: "/app/activities/" + row.id } : undefined;
  };
  const [news, today, next, badges] = await Promise.all([
    notice(),
    leads(),
    nextTask(),
    readWorkspaceNavigationBadges(ctx, authorizedWorkspaceNavigation(ctx)),
  ]);
  const { myDay, approvalInbox } = badges;
  return {
    unread: news.unread,
    facts: [
      ...news.facts,
      ...(myDay ? [{ kind: "due" as const, count: myDay.count, href: "/app/my-day", next }] : []),
      ...(approvalInbox
        ? [
            {
              kind: "approvals" as const,
              count: approvalInbox.count,
              more: approvalInbox.more || undefined,
              href: "/app/approvals",
            },
          ]
        : []),
      ...today,
    ],
  };
}

async function platformBrief(access: PlatformAccess): Promise<GuideBrief> {
  const db = await createClient();
  const none = Promise.resolve<GuideFact[]>([]);
  const week = new Date(Date.now() - 7 * 86_400_000).toISOString();
  const [inbox, tickets, organizations, invoices] = await Promise.all([
    getPlatformInbox(15),
    canPlatform(access, "support.read")
      ? db
          .from("support_tickets")
          .select("id", { count: "exact", head: true })
          .in("status", ["open", "in_progress"])
          .then((r) => fact("tickets", r, "/admin/support"))
      : none,
    canPlatform(access, "organizations.read")
      ? db
          .from("organizations")
          .select("id", { count: "exact", head: true })
          .gte("created_at", week)
          .then((r) => fact("organizations", r, "/admin/organizations"))
      : none,
    canPlatform(access, "billing.read")
      ? db
          .from("billing_invoices")
          .select("id", { count: "exact", head: true })
          .eq("status", "overdue")
          .then((r) => fact("overdueInvoices", r, "/admin/billing"))
      : none,
  ]);
  const unread = inbox.rows.filter((row) => !row.read_at);
  const latest = unread[0];
  return {
    unread: unread.length,
    facts: [
      ...(latest
        ? [
            {
              kind: "notice" as const,
              count: unread.length,
              text: latest.title.slice(0, 300),
              href: latest.link && /^\/(?!\/)/.test(latest.link) ? latest.link : "/admin/notifications",
            },
          ]
        : []),
      ...tickets,
      ...invoices,
      ...organizations,
    ],
  };
}

export async function GET(request: Request) {
  const requestId = requestIdOf(request);
  const portal = new URL(request.url).searchParams.get("portal");
  const headers = { "cache-control": "private, no-store", "x-request-id": requestId };
  if (portal === "platform") {
    const decision = decidePlatformAccess(await getAccessSummary());
    if (decision.kind !== "allowed") return jsonError(403, "forbidden", "Platform access required", requestId);
    return jsonOk(await platformBrief(decision.access), { headers });
  }
  if (portal !== "workspace") return jsonError(400, "invalid_portal", "Unknown portal", requestId);
  const workspace = await resolveWorkspace();
  if (!workspace.ok) return jsonError(403, "forbidden", "Workspace access required", requestId);
  return jsonOk(await workspaceBrief(workspace.ctx), { headers });
}
