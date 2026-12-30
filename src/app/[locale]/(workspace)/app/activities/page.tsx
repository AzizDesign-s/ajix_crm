import { ErrorState } from "@/components/ui/feedback";
import { DeletedRecordsLink, DeletedRecordsView } from "@/features/records/deleted-records-view";
import type { ActivityRow as StoredActivity } from "@/features/activities/activity-row";
import { getLocale, getTranslations } from "next-intl/server";
import { AdminListPagination, AdminListToolbar } from "@/components/platform/admin-list-controls";

import { CheckCircle2, Clock, Columns3, ListChecks, TriangleAlert } from "lucide-react";
import { buttonClass } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import { StatCard } from "@/components/ui/card";
import { SegmentedGroup, SegmentLink } from "@/components/ui/segmented";
import { PageHeader, LinkTabs } from "@/components/ui/page-header";
import { ACTIVITY_STATUSES, ACTIVITY_TYPES, LEAD_PRIORITIES } from "@/config/site";
import { ActivityList, NewActivity, type ActivityRow } from "@/features/activities/components";
import {
  activityAudience,
  activityCreatedByMe,
  activityLens,
  activityPriorityFilter,
  verifiedActivityTeam,
} from "@/features/activities/task-view";
import {
  verifiedWorkloadCount,
  workloadFilter,
  workloadKinds,
  workloadLens,
} from "@/features/activities/task-workload";
import { formatNumber } from "@/lib/utils";
import { fieldAccess } from "@/lib/permissions";
import { activityOwnerOptions, meetingPeopleOptions, memberNameMap, memberOptions } from "@/features/crm/lookups";
import { requirePermission } from "@/lib/auth/workspace";
import { buildQueryString, escapeSearch, first, parseListParams, type SearchParams } from "@/lib/list-params";
import { canActOnRecord, canWrite, scopeOf } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";

export async function generateMetadata() {
  const t = await getTranslations("activities");
  return { title: t("title") };
}

export default async function ActivitiesPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const ctx = await requirePermission("activities.read");
  const locale = await getLocale();
  const ar = locale === "ar";
  const t = await getTranslations("activities");
  const tt = await getTranslations("activities.types");
  const ts = await getTranslations("activities.statuses");
  const tc = await getTranslations("common");
  const tn = await getTranslations("nav");
  const tp = await getTranslations("priority");
  const sp = await searchParams;
  if (sp.view === "deleted") return <DeletedRecordsView ctx={ctx} table="activities" params={sp} />;
  const copy = await getTranslations("activityTaskView");
  const board = await getTranslations("taskBoard");
  const tasks = sp.view === "tasks";
  const list = parseListParams(sp, {
    sortable: ["due_at"],
    defaultSort: "due_at",
    defaultDirection: "asc",
    filters: ["who", "status", "type", "due", "owner", "priority", "creator"],
  });
  const orgId = ctx.organization.id;
  const supabase = await createClient();
  const readScope = scopeOf(ctx, "activities.read");
  const teamId = ctx.membership.team_id;
  const priority = activityPriorityFilter(list.filters.priority);
  const creatorVisible = fieldAccess(ctx, "activity", "created_by") !== "hidden";
  const createdByMe = activityCreatedByMe(list.filters.creator, tasks, creatorVisible);
  const who = activityAudience(list.filters.who, readScope, Boolean(teamId));
  const needsTeam =
    who === "team" ||
    ["activities.update", "activities.delete"].some((p) => canWrite(ctx, p) && scopeOf(ctx, p) === "team");
  const members =
    needsTeam && teamId
      ? await supabase
          .from("organization_memberships")
          .select("user_id")
          .eq("organization_id", orgId)
          .eq("team_id", teamId)
      : null;
  const teamOwners = new Set((members?.data ?? []).map((m) => m.user_id));
  const now = new Date();
  const scoped = <T extends string>(selected: T, bucket: ReturnType<typeof activityLens>, head = false) => {
    // Who created a task cannot be read from the table directly, so that filter runs inside the database.
    let read = createdByMe
      ? supabase
          .rpc("workspace_activity_rows", { p_org: orgId, p_created_by_me: true }, { get: true, count: "exact", head })
          .select(selected)
      : supabase
          .from("activities")
          .select(selected, { count: "exact", head })
          .eq("organization_id", orgId)
          .is("deleted_at", null);
    if (who === "mine") read = read.eq("owner_id", ctx.userId);
    if (who === "team") read = teamOwners.size ? read.in("owner_id", [...teamOwners]) : read.is("id", null);
    if (list.filters.owner && who !== "mine") read = read.eq("owner_id", list.filters.owner);
    if (tasks) read = read.eq("type", "task");
    else if (list.filters.type) read = read.eq("type", list.filters.type);
    if (list.q) read = read.ilike("subject", `%${escapeSearch(list.q)}%`);
    if (priority) read = read.eq("priority", priority);
    if (bucket.statuses.length) read = read.in("status", [...bucket.statuses]);
    if (bucket.from) read = read.gte("due_at", bucket.from);
    if (bucket.before) read = read.lt("due_at", bucket.before);
    if (bucket.completedFrom) read = read.gte("completed_at", bucket.completedFrom);
    if (bucket.completedBefore) read = read.lt("completed_at", bucket.completedBefore);
    if (bucket.withoutDueDate) read = read.is("due_at", null);
    return read;
  };
  const completedAtVisible = ["completed_at", "status", "owner_id"].every(
    (field) => fieldAccess(ctx, "activity", field) !== "hidden",
  );
  const requestedDue = list.filters.due === "completed-today" && !completedAtVisible ? undefined : list.filters.due;
  const lens = activityLens(requestedDue, list.filters.status, ctx.organization.timezone, now);
  const query = scoped(
    "id, type, subject, status, priority, due_at, start_at, owner_id, lead_id, contact_id, deal_id, company_id, quotation_id, recurrence, recurrence_parent_id",
    lens,
  );
  const canSummarize =
    tasks &&
    !members?.error &&
    ["status", "due_at", "owner_id", "type", ...(priority ? ["priority"] : []), ...(list.q ? ["subject"] : [])].every(
      (field) => fieldAccess(ctx, "activity", field) !== "hidden",
    );
  const workloadRequest = canSummarize
    ? Promise.all(workloadKinds.map((kind) => scoped("id", workloadLens(kind, ctx.organization.timezone, now), true)))
    : Promise.resolve([]);
  const [{ data: read, count, error }, names, owners, assignable, workload, people] = await Promise.all([
    query
      .order("due_at", { ascending: list.direction === "asc", nullsFirst: false })
      .order("start_at", { ascending: true, nullsFirst: false })
      .order("id", { ascending: true })
      .range(list.from, list.to),
    memberNameMap(orgId),
    memberOptions(orgId),
    activityOwnerOptions(ctx),
    workloadRequest,
    meetingPeopleOptions(ctx),
  ]);

  const data = read as StoredActivity[] | null;
  const activityIds = (data ?? []).map(({ id }) => id);
  const { data: labels } = activityIds.length
    ? await supabase.rpc("workspace_activity_labels", { p_org: orgId, p_activity_ids: activityIds })
    : { data: [] };
  const relatedKinds = ["deals", "leads", "contacts", "companies", "quotations"] as const;
  const relatedByActivity = new Map(
    (Array.isArray(labels) ? labels : []).flatMap((link) => {
      const kind = relatedKinds.find((value) => value === link.kind);
      return kind && typeof link.record_id === "string"
        ? [[link.activity_id, { href: `/app/${kind}/${link.record_id}`, label: link.label ?? tn(kind) }] as const]
        : [];
    }),
  );

  const rows: ActivityRow[] = (data ?? []).map((a) => {
    const related = relatedByActivity.get(a.id) ?? null;
    const sameTeam = verifiedActivityTeam(teamOwners, a.owner_id);
    const editable =
      canWrite(ctx, "activities.update") && canActOnRecord(ctx, "activities.update", a.owner_id, sameTeam);
    return {
      id: a.id,
      type: a.type,
      subject: a.subject,
      status: a.status,
      priority: a.priority,
      due_at: a.due_at,
      start_at: a.start_at,
      owner_name: a.owner_id ? (names.get(a.owner_id) ?? null) : null,
      related,
      can_repeat:
        a.type === "task" &&
        a.status === "completed" &&
        a.owner_id === ctx.userId &&
        !a.lead_id &&
        !a.contact_id &&
        !a.company_id &&
        !a.deal_id &&
        !a.quotation_id &&
        !a.recurrence &&
        !a.recurrence_parent_id &&
        canWrite(ctx, "activities.create"),
      can_edit: editable,
      can_delete:
        editable &&
        canWrite(ctx, "activities.delete") &&
        canActOnRecord(ctx, "activities.delete", a.owner_id, sameTeam),
    };
  });

  const dueTabs = [
    { key: "all", label: tc("all") },
    ...(tasks ? [{ key: "pending", label: ar ? "مفتوحة" : "Open" }] : []),
    { key: "overdue", label: t("overdue") },
    { key: "today", label: tc("today") },
    { key: "tomorrow", label: copy("tomorrow") },
    { key: "week", label: copy("upcoming") },
    { key: "no-date", label: copy("noDueDate") },
    { key: "completed", label: ts("completed") },
    ...(completedAtVisible ? [{ key: "completed-today", label: copy("completedToday") }] : []),
  ];

  const toolbar = (
    <AdminListToolbar
      resultCount={count ?? undefined}
      sort={{
        label: copy(list.direction === "asc" ? "dueSoonest" : "dueLatest"),
        options: (["asc", "desc"] as const).map((dir) => ({
          label: copy(dir === "asc" ? "dueSoonest" : "dueLatest"),
          href: "/app/activities" + buildQueryString(sp, { sort: "due_at", dir, page: null }),
        })),
      }}
      filters={[
        {
          key: "priority",
          label: tc("priority"),
          options: LEAD_PRIORITIES.map((value) => ({ value, label: tp(value) })),
        },
        {
          key: "who",
          label: t("mine"),
          options: [
            { value: "mine", label: t("mine") },
            ...(teamId && (readScope === "team" || readScope === "all")
              ? [{ value: "team", label: copy("team") }]
              : []),
            ...(readScope === "all" ? [{ value: "all", label: t("everyone") }] : []),
          ],
        },
        ...(tasks && creatorVisible
          ? [{ key: "creator", label: copy("creator"), options: [{ value: "me", label: copy("createdByMe") }] }]
          : []),
        ...(lens.active === "all"
          ? [
              {
                key: "status",
                label: tc("status"),
                options: [
                  { value: "all", label: tc("all") },
                  ...ACTIVITY_STATUSES.map((s) => ({ value: s, label: ts(s) })),
                ],
              },
            ]
          : []),
        ...(!tasks
          ? [{ key: "type", label: tc("type"), options: ACTIVITY_TYPES.map((v) => ({ value: v, label: tt(v) })) }]
          : []),
        ...(who !== "mine"
          ? [
              {
                key: "owner",
                label: tc("owner"),
                options: who === "team" ? owners.filter((o) => teamOwners.has(o.value)) : owners,
              },
            ]
          : []),
      ]}
    />
  );

  return (
    <>
      <PageHeader
        title={tasks ? copy("tasks") : t("title")}
        actions={
          <>
            {tasks ? (
              <Link href="/app/activities/board" className={buttonClass("outline")}>
                <Columns3 aria-hidden />
                {board("title")}
              </Link>
            ) : (
              <DeletedRecordsLink table="activities" />
            )}
            {canWrite(ctx, "activities.create") ? (
              <NewActivity
                // A quick-create link opened from this same page must open the form again.
                key={[first(sp.new), first(sp.new) && first(sp.type)].join(":")}
                owners={assignable}
                people={people}
                timezone={ctx.organization.timezone}
              />
            ) : null}
          </>
        }
      />
      <SegmentedGroup label={t("title")} className="mb-4">
        <SegmentLink
          active={!tasks}
          href={"/app/activities" + buildQueryString(sp, { view: null, page: null, type: null })}
        >
          {t("title")}
        </SegmentLink>
        <SegmentLink
          active={tasks}
          href={"/app/activities" + buildQueryString(sp, { view: "tasks", page: null, type: null })}
        >
          {copy("tasks")}
        </SegmentLink>
      </SegmentedGroup>
      <LinkTabs
        active={lens.active}
        tabs={dueTabs.map((d) => ({
          key: d.key,
          label: d.label,
          href: `/app/activities${buildQueryString(sp, { due: d.key === "all" ? null : d.key, page: null })}`,
        }))}
      />
      {canSummarize ? (
        <section aria-label={ar ? "عبء المهام" : "Task workload"} className="mb-5 space-y-2">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {workloadKinds.map((kind, index) => {
              const result = workload[index];
              const value = result ? verifiedWorkloadCount(result) : null;
              const title = {
                total: ar ? "إجمالي المهام" : "Total tasks",
                open: ar ? "مهام مفتوحة" : "Open tasks",
                overdue: t("overdue"),
                completed: ts("completed"),
              }[kind];
              const href =
                "/app/activities" + buildQueryString(sp, { ...workloadFilter(kind), page: null, type: null });
              return (
                <StatCard
                  key={kind}
                  icon={
                    {
                      total: <ListChecks />,
                      open: <Clock />,
                      overdue: <TriangleAlert />,
                      completed: <CheckCircle2 />,
                    }[kind]
                  }
                  color={({ total: "people", open: "money", overdue: "time", completed: "progress" } as const)[kind]}
                  label={title}
                  value={value === null ? "—" : formatNumber(value, locale)}
                  hint={value === null ? (ar ? "غير متاح" : "Unavailable") : undefined}
                  href={value === null ? undefined : "/" + locale + href}
                />
              );
            })}
          </div>
          <p className="text-xs text-muted">{copy("workloadCountHint")}</p>
        </section>
      ) : null}
      {error || (who === "team" && members?.error) ? (
        <>
          <div className="mb-3">{toolbar}</div>
          <ErrorState title={copy("unavailable")} />
        </>
      ) : (
        <ActivityList
          repeatOrganizationId={orgId}
          assignable={assignable}
          rows={rows}
          timezone={ctx.organization.timezone}
          toolbar={toolbar}
          footer={
            (count ?? 0) > 0 ? (
              <AdminListPagination page={list.page} pageSize={list.pageSize} total={count ?? 0} />
            ) : undefined
          }
        />
      )}
    </>
  );
}
