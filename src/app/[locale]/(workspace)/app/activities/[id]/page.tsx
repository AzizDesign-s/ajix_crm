import { MeetingScheduleControl } from "@/features/calendar/meeting-schedule-control";
import { meetingSchedule } from "@/features/calendar/meeting-schedule-action";
import { WorkspaceTaskHistory } from "@/features/activities/workspace-task-history";
import { MeetingParticipants } from "@/features/calendar/meeting-participants";
import { meetingParticipants } from "@/features/calendar/meeting-participants-action";
import { TaskReminderCard } from "@/features/activities/task-reminder";
import { taskReminder } from "@/features/activities/task-reminder-model";
import { ActivityActions, type ActivityEditField } from "@/features/activities/activity-actions";
import { TaskSubtasks } from "@/features/activities/task-subtasks";
import { AttachmentsPanel } from "@/components/shared/record-panels";
import { can, canActOnRecord, canWrite, fieldAccess, scopeOf } from "@/lib/permissions";
import { taskSubtasks } from "@/features/activities/task-subtasks-action";
import { WorkspaceRecordFavorite } from "@/components/shared/workspace-record-favorite";
import { recordRecentlyViewed } from "@/features/shell/actions";
import { ActivityTypeIcon } from "@/features/activities/activity-type";
import { ActivityComments } from "@/features/activities/activity-comments";
import { collaborationItems } from "@/features/records/collaboration-model";
import { activityCommentsSchema } from "@/features/activities/activity-comment-model";
import { getTranslations } from "next-intl/server";
import { z } from "zod";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Badge, StatusBadge } from "@/components/ui/badge";
import { ErrorState, EmptyState } from "@/components/ui/feedback";
import { buttonClass } from "@/components/ui/button";
import { PageHeader, DescriptionList } from "@/components/ui/page-header";
import { workspaceActivityDetail, activityRelatedPath } from "@/features/activities/workspace-activity-detail-model";
import { memberNameMap } from "@/features/crm/lookups";
import { Link } from "@/i18n/navigation";
import { requirePermission } from "@/lib/auth/workspace";
import { createClient } from "@/lib/supabase/server";
import { formatDateTime } from "@/lib/utils";

export async function generateMetadata() {
  const t = await getTranslations("nav");
  return { title: t("activities") };
}

export default async function ActivityDetail({ params }: { params: Promise<{ id: string; locale: string }> }) {
  const { id, locale } = await params;
  const ctx = await requirePermission("activities.read");
  const [t, tc, tt, ts, tp, tn] = await Promise.all([
    getTranslations("workspaceActivityDetail"),
    getTranslations("common"),
    getTranslations("activities.types"),
    getTranslations("activities.statuses"),
    getTranslations("priority"),
    getTranslations("nav"),
  ]);
  const safeId = z.uuid().safeParse(id);
  const back = (
    <Link href="/app/activities" className={buttonClass("outline", "sm")}>
      {t("back")}
    </Link>
  );
  const response = safeId.success
    ? await (
        await createClient()
      ).rpc("workspace_activity_detail", { p_org: ctx.organization.id, p_activity: safeId.data })
    : null;
  const parsed = workspaceActivityDetail.safeParse(response?.error ? null : response?.data);
  if (!parsed.success)
    return (
      <>
        <PageHeader title={t("title")} actions={back} />
        <ErrorState title={t("unavailable")} />
      </>
    );
  const { record, related } = parsed.data;
  void recordRecentlyViewed("activity", id);
  const commentsResult = await (
    await createClient()
  ).rpc("workspace_activity_comments", { p_org: ctx.organization.id, p_activity: id, p_operation: "list" });
  const threads = await (
    await createClient()
  ).rpc("workspace_collaboration", { p_org: ctx.organization.id, p_entity: "activity", p_record: id });
  const collaboration = collaborationItems.safeParse(threads.error ? null : threads.data);
  const comments = activityCommentsSchema.safeParse(commentsResult.error ? null : commentsResult.data);
  const names = await memberNameMap(ctx.organization.id);
  const taskAttachmentsVisible = record.type === "task" && fieldAccess(ctx, "activity", "id") !== "hidden";
  const taskAttachments = taskAttachmentsVisible
    ? await (async () => {
        const supabase = await createClient();
        const [files, writable] = await Promise.all([
          supabase
            .from("attachments")
            .select("id, file_name, mime_type, size_bytes, created_at, owner_id")
            .eq("organization_id", ctx.organization.id)
            .eq("activity_id", id)
            .is("deleted_at", null)
            .order("created_at", { ascending: false })
            .order("id"),
          supabase.rpc("workspace_can_attach", {
            p_org: ctx.organization.id,
            p_entity: "activity",
            p_id: id,
          }),
        ]);
        if (files.error) return null;
        return {
          canUpload: !writable.error && writable.data === true,
          rows: (files.data ?? []).map((row) => ({
            ...row,
            owner_name: row.owner_id ? (names.get(row.owner_id) ?? null) : null,
            canDelete: row.owner_id === ctx.userId || canWrite(ctx, "settings.manage"),
          })),
        };
      })()
    : null;
  const date = (v: string | null | undefined) => (v ? formatDateTime(v, locale, ctx.organization.timezone) : "—");
  const meeting = record.type === "meeting";
  const sameTeam = async () => {
    if (!record.owner_id || !ctx.membership.team_id || scopeOf(ctx, "activities.update") !== "team") return false;
    const { data } = await (
      await createClient()
    )
      .from("organization_memberships")
      .select("user_id")
      .eq("organization_id", ctx.organization.id)
      .eq("team_id", ctx.membership.team_id)
      .eq("user_id", record.owner_id)
      .maybeSingle();
    return Boolean(data);
  };
  const editable =
    canWrite(ctx, "activities.update") &&
    record.owner_id !== undefined &&
    canActOnRecord(ctx, "activities.update", record.owner_id, await sameTeam());
  const editFields = (["subject", "priority", "due_at", "description"] as ActivityEditField[]).filter(
    (field) => field in record && fieldAccess(ctx, "activity", field) === "edit",
  );
  const readReminder = async () => {
    const { data, error } = await (
      await createClient()
    ).rpc("workspace_task_reminder", { p_org: ctx.organization.id, p_task: id, p_operation: "read" });
    const reminder = taskReminder.safeParse(error ? null : data);
    return reminder.success ? reminder.data : null;
  };
  return (
    <>
      <PageHeader
        title={record.subject ? <bdi>{record.subject}</bdi> : t("title")}
        breadcrumbs={[{ label: tn("activities"), href: "/app/activities" }, { label: t("title") }]}
        meta={record.status ? <StatusBadge status={record.status} label={ts(record.status)} /> : null}
        actions={
          <>
            <WorkspaceRecordFavorite kind="activity" id={id} />
            {back}
            {editable ? (
              <ActivityActions
                key={record.updated_at}
                activity={{ ...record, id }}
                fields={editFields}
                timezone={ctx.organization.timezone}
              />
            ) : null}
            {record.type === "task" ? (
              <Link className={buttonClass("outline", "sm")} href={"/app/activities/" + id + "/checklist"}>
                {t("checklist")}
              </Link>
            ) : null}
          </>
        }
      />
      <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="min-w-0 space-y-4">
          <Card>
            <CardHeader title={t("summary")} />
            <CardBody className="space-y-4">
              <DescriptionList
                items={[
                  ...(record.type
                    ? [
                        {
                          label: tc("type"),
                          value: (
                            <span className="flex items-center gap-2">
                              <ActivityTypeIcon type={record.type} />
                              {tt(record.type)}
                            </span>
                          ),
                        },
                      ]
                    : []),
                  ...(record.priority
                    ? [
                        {
                          label: tc("priority"),
                          value: (
                            <Badge tone={record.priority === "urgent" || record.priority === "high" ? "red" : "slate"}>
                              {tp(record.priority)}
                            </Badge>
                          ),
                        },
                      ]
                    : []),
                  ...(record.owner_id !== undefined
                    ? [{ label: tc("owner"), value: names.get(record.owner_id ?? "") ?? "—" }]
                    : []),
                  ...(record.due_at !== undefined ? [{ label: t("due"), value: date(record.due_at) }] : []),
                  // Details nobody filled in are left out, but a meeting always shows its times.
                  ...(record.start_at || (record.start_at !== undefined && meeting)
                    ? [{ label: t("start"), value: date(record.start_at) }]
                    : []),
                  ...(record.end_at || (record.end_at !== undefined && meeting)
                    ? [{ label: t("end"), value: date(record.end_at) }]
                    : []),
                  ...(record.completed_at ? [{ label: t("completed"), value: date(record.completed_at) }] : []),
                  ...(record.location ? [{ label: t("location"), value: <bdi>{record.location}</bdi> }] : []),
                  ...(record.outcome ? [{ label: t("outcome"), value: <bdi>{record.outcome}</bdi> }] : []),
                ]}
              />
              {record.description ? (
                <div className="space-y-1 border-t border-border pt-4">
                  <p className="text-xs font-medium text-muted">{t("description")}</p>
                  <p className="text-sm break-words whitespace-pre-wrap" dir="auto">
                    {record.description}
                  </p>
                </div>
              ) : null}
            </CardBody>
          </Card>
          {record.type === "task" ? (
            <TaskSubtasks
              task={id}
              initial={await taskSubtasks(id, "list")}
              canCreate={canWrite(ctx, "activities.create")}
            />
          ) : null}
          {record.type === "meeting" &&
          can(ctx, "calendar.read") &&
          fieldAccess(ctx, "activity", "participants") !== "hidden" ? (
            <div className="min-w-0">
              <MeetingParticipants meeting={id} initial={await meetingParticipants(id, "list")} />
            </div>
          ) : null}
          {taskAttachmentsVisible ? (
            <div className="min-w-0">
              {taskAttachments ? (
                <AttachmentsPanel
                  workspaceId={ctx.organization.id}
                  entity="activity"
                  entityId={id}
                  attachments={taskAttachments.rows}
                  canUpload={taskAttachments.canUpload}
                />
              ) : (
                <ErrorState title={t("attachmentsUnavailable")} />
              )}
            </div>
          ) : null}
          <div>
            <ActivityComments
              activity={id}
              workspaceId={ctx.organization.id}
              collaboration={collaboration.success ? collaboration.data : null}
              timezone={ctx.organization.timezone}
              editable={comments.success && comments.data.editable}
              rows={
                comments.success
                  ? comments.data.rows.map((row) => ({ ...row, author: names.get(row.author_id ?? "") ?? null }))
                  : null
              }
            />
          </div>
          {record.type === "task" ? <WorkspaceTaskHistory ctx={ctx} id={id} locale={locale} /> : null}
        </div>
        <aside aria-label={t("related")} className="min-w-0 space-y-4">
          <Card>
            <CardHeader title={t("related")} />
            <CardBody>
              {related.length ? (
                <ul className="-mx-2 space-y-1">
                  {related.map((item) => (
                    <li key={item.kind + item.id}>
                      <Link
                        className="block rounded-lg px-2 py-1.5 text-sm font-medium break-words hover:bg-surface-muted"
                        href={"/app/" + activityRelatedPath[item.kind] + "/" + item.id}
                      >
                        <bdi>{item.label}</bdi>
                        <span className="block text-xs font-normal text-muted">
                          {tn(activityRelatedPath[item.kind])}
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              ) : (
                <EmptyState compact title={t("noRelated")} />
              )}
            </CardBody>
          </Card>

          {record.type === "meeting" && can(ctx, "calendar.read") ? (
            <MeetingScheduleControl
              meeting={id}
              timezone={ctx.organization.timezone}
              initial={await meetingSchedule({ operation: "read", meeting: id })}
            />
          ) : null}

          {record.type === "task" ? (
            <TaskReminderCard task={id} initial={await readReminder()} timezone={ctx.organization.timezone} />
          ) : null}
        </aside>
      </div>
    </>
  );
}
