import { List } from "lucide-react";
import type { ActivityRow } from "@/features/activities/activity-row";
import { getTranslations } from "next-intl/server";
import type { KanbanColumn } from "@/components/kanban/kanban-board";
import { buttonClass } from "@/components/ui/button";
import { ErrorState } from "@/components/ui/feedback";
import { LinkTabs } from "@/components/ui/page-header";
import { ACTIVITY_STATUSES } from "@/config/site";
import { TaskBoard } from "@/features/activities/task-board";
import { activityAudience } from "@/features/activities/task-view";
import { memberNameMap } from "@/features/crm/lookups";
import { OptimusCommercialHeader, OptimusCommercialScreen } from "@/features/platform/optimus-commercial-ui";
import { Link } from "@/i18n/navigation";
import { requirePermission } from "@/lib/auth/workspace";
import { daysAgoIso, formatDateTime } from "@/lib/utils";
import { first, type SearchParams } from "@/lib/list-params";
import { canWrite, fieldAccess, scopeOf } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";

const LIMIT = 300;
const tones = { open: "blue", in_progress: "amber", completed: "green", cancelled: "slate" } as const;

export async function generateMetadata() {
  const t = await getTranslations("taskBoard");
  return { title: t("title") };
}

export default async function TaskBoardPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<SearchParams>;
}) {
  const { locale } = await params;
  const ctx = await requirePermission("activities.read");
  const t = await getTranslations("taskBoard");
  const ta = await getTranslations("activities");
  const ts = await getTranslations("activities.statuses");
  const tp = await getTranslations("priority");
  const copy = await getTranslations("activityTaskView");
  const orgId = ctx.organization.id;
  const teamId = ctx.membership.team_id;
  const scope = scopeOf(ctx, "activities.read");
  const who = activityAudience(first((await searchParams).who), scope, Boolean(teamId));
  const db = await createClient();
  const team =
    who === "team"
      ? await db.from("organization_memberships").select("user_id").eq("organization_id", orgId).eq("team_id", teamId)
      : null;
  const hidden = (field: string) => fieldAccess(ctx, "activity", field) === "hidden";
  let query = db
    .rpc("workspace_activity_rows", { p_org: orgId, p_type: "task" }, { get: true })
    .select("id, subject, status, priority, due_at, owner_id")
    // Finished tasks leave the board after 30 days; the list keeps them.
    .or(`status.in.(open,in_progress),updated_at.gte.${daysAgoIso(30)}`);
  if (who === "mine") query = query.eq("owner_id", ctx.userId);
  if (who === "team")
    query = query.in(
      "owner_id",
      (team?.data ?? []).map((m) => m.user_id),
    );
  const [{ data: read, error }, names] = await Promise.all([
    query
      .order("due_at", { ascending: true, nullsFirst: false })
      .order("id")
      .limit(LIMIT + 1),
    memberNameMap(orgId),
  ]);
  const data = read as ActivityRow[] | null;
  const audiences = [
    { key: "mine", label: ta("mine") },
    ...(teamId && (scope === "team" || scope === "all") ? [{ key: "team", label: copy("team") }] : []),
    ...(scope === "all" ? [{ key: "all", label: ta("everyone") }] : []),
  ];
  const tasks = (data ?? []).slice(0, LIMIT);
  const columns: KanbanColumn[] = ACTIVITY_STATUSES.map((status) => ({
    id: status,
    title: ts(status),
    tone: tones[status],
    items: tasks
      .filter((task) => task.status === status)
      .map((task) => ({
        id: task.id,
        title: hidden("subject") ? copy("tasks") : task.subject,
        href: `/app/activities/${task.id}`,
        owner: who !== "mine" && task.owner_id ? names.get(task.owner_id) : null,
        badge:
          !hidden("priority") && task.priority
            ? {
                label: tp(task.priority),
                tone: task.priority === "urgent" || task.priority === "high" ? "red" : "slate",
              }
            : null,
        meta: !hidden("due_at") && task.due_at ? formatDateTime(task.due_at, locale, ctx.organization.timezone) : null,
      })),
  }));
  return (
    <OptimusCommercialScreen>
      <OptimusCommercialHeader
        area="audit"
        title={t("title")}
        description={t("hint")}
        actions={
          <Link href="/app/activities?view=tasks" className={buttonClass("outline")}>
            <List />
            {t("list")}
          </Link>
        }
      />
      {audiences.length > 1 ? (
        <LinkTabs active={who} tabs={audiences.map((a) => ({ ...a, href: `/app/activities/board?who=${a.key}` }))} />
      ) : null}
      {error || team?.error || hidden("status") ? (
        <ErrorState title={copy("unavailable")} />
      ) : (
        <>
          {(data?.length ?? 0) > LIMIT ? (
            <p role="status" className="text-sm text-muted">
              {t("limited", { count: LIMIT })}
            </p>
          ) : null}
          <TaskBoard
            columns={columns}
            readOnly={!canWrite(ctx, "activities.update") || fieldAccess(ctx, "activity", "status") !== "edit"}
          />
        </>
      )}
    </OptimusCommercialScreen>
  );
}
