import { z } from "zod";
import { getTranslations } from "next-intl/server";
import { OptimusCreateFrame } from "@/components/platform/optimus-create-form";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Disclosure } from "@/components/ui/disclosure";
import { ErrorState, EmptyState } from "@/components/ui/feedback";
import { buttonClass } from "@/components/ui/button";
import { LinkTabs } from "@/components/ui/page-header";
import { first, type SearchParams } from "@/lib/list-params";
import { CompleteTick } from "@/features/activities/activity-actions";
import { MyDayOverview } from "@/features/activities/my-day-overview";
import { PriorityCustomers } from "@/features/activities/priority-customers";
import { dayGreeting, myDayBounds, upcomingDeadlineBounds } from "@/features/activities/my-day";
import { availableDocumentKinds } from "@/features/records/workspace-documents";
import { Link } from "@/i18n/navigation";
import { getAccessSummary } from "@/lib/auth/session";
import { requirePermission } from "@/lib/auth/workspace";
import { can, canWrite, hasModule, fieldAccess } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { cn, formatDateTime } from "@/lib/utils";
const limit = 15;

export async function generateMetadata() {
  const t = await getTranslations("nav");
  return { title: t("myDay") };
}

export default async function MyDay({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<SearchParams>;
}) {
  const ctx = await requirePermission("activities.read");
  const { locale } = await params;
  const nav = await getTranslations("nav");
  const t = await getTranslations("myDay");
  const now = new Date();
  const { start, end, day } = myDayBounds(ctx.organization.timezone, now);
  const range = first((await searchParams).upcoming) === "week" ? "week" : "tomorrow";
  const next = upcomingDeadlineBounds(ctx.organization.timezone, range, now);
  const db = await createClient();
  const performance = await db.rpc("workspace_personal_performance_available", { p_org: ctx.organization.id });
  const tp = await getTranslations("workspacePersonalPerformance");
  const td = await getTranslations("workspaceDocuments");
  const taskCopy = await getTranslations("activityTaskView");
  const overview = await getTranslations("myDayOverview");
  const types = await getTranslations("activities.types");
  const name = (await getAccessSummary())?.full_name?.trim().split(/\s+/)[0];
  const greeting = overview(`greeting.${dayGreeting(ctx.organization.timezone, now)}`);
  const shortcuts = [
    ...(canWrite(ctx, "activities.create")
      ? (["task", "call", "meeting", "follow_up"] as const).map((type) => ({
          key: type,
          label: types(type),
          href: "/app/activities?new=1&type=" + type,
        }))
      : []),
    ...(canWrite(ctx, "leads.create") ? [{ key: "lead", label: overview("lead"), href: "/app/leads/new" }] : []),
    ...(canWrite(ctx, "deals.create") ? [{ key: "deal", label: overview("deal"), href: "/app/deals/new" }] : []),
  ];
  const own = () =>
    db
      .from("activities")
      .select("id,subject,due_at", { count: "exact" })
      .eq("organization_id", ctx.organization.id)
      .eq("owner_id", ctx.userId)
      .in("status", ["open", "in_progress"])
      .is("deleted_at", null);
  const showCompleted = ["subject", "owner_id", "status", "completed_at"].every(
    (field) => fieldAccess(ctx, "activity", field) !== "hidden",
  );
  const completed = showCompleted
    ? db
        .from("activities")
        .select("id,subject,due_at:completed_at", { count: "exact" })
        .eq("organization_id", ctx.organization.id)
        .eq("owner_id", ctx.userId)
        .eq("status", "completed")
        .is("deleted_at", null)
        .gte("completed_at", start)
        .lt("completed_at", end)
        .order("completed_at", { ascending: false })
        .order("id")
        .limit(limit)
    : Promise.resolve(null);
  const showRecent = ["subject", "owner_id", "status", "updated_at"].every(
    (field) => fieldAccess(ctx, "activity", field) !== "hidden",
  );
  const recentlyUpdated = showRecent
    ? db
        .rpc("workspace_my_recent_activities", { p_org: ctx.organization.id }, { count: "exact" })
        .order("due_at", { ascending: false })
        .order("id")
        .limit(limit)
        .then((result) => {
          const rows = z
            .array(z.object({ id: z.string().uuid(), subject: z.string(), due_at: z.string() }))
            .safeParse(result.data);
          if (result.error || !rows.success) return { data: null, count: null, error: true };
          return { data: rows.data, count: result.count, error: null };
        })
    : Promise.resolve(null);
  const recentlyAssigned = showRecent
    ? db
        .rpc("workspace_my_recent_assignments", { p_org: ctx.organization.id }, { count: "exact" })
        .order("due_at", { ascending: false })
        .order("id")
        .limit(limit)
        .then((result) => {
          const rows = z
            .array(z.object({ id: z.string().uuid(), subject: z.string(), due_at: z.string() }))
            .safeParse(result.data);
          if (result.error || !rows.success) return { data: null, count: null, error: true };
          return { data: rows.data, count: result.count, error: null };
        })
    : Promise.resolve(null);
  const [today, overdue, upcoming, noDue, completedToday, recentUpdates, recentAssignments] = await Promise.all([
    own().gte("due_at", start).lt("due_at", end).order("due_at").order("id").limit(limit),
    own().lt("due_at", start).order("due_at").order("id").limit(limit),
    own().gte("due_at", next.start).lt("due_at", next.end).order("due_at").order("id").limit(limit),
    own().eq("type", "task").is("due_at", null).order("id").limit(limit),
    completed,
    recentlyUpdated,
    recentlyAssigned,
  ]);
  type Row = { id: string; subject: string; due_at: string | null };
  type Result = { data: Row[] | null; count: number | null; error: unknown };
  const listed = new Set(
    [overdue, today, upcoming, noDue].flatMap((result) => (result.data ?? []).map((row) => row.id)),
  );
  const without = (result: Result | null): Result | null => {
    if (!result || result.error) return result;
    const data = (result.data ?? []).filter((row) => !listed.has(row.id));
    data.forEach((row) => listed.add(row.id));
    return { data, count: null, error: null };
  };
  const justAssigned = new Set((recentAssignments?.data ?? []).map((row) => row.id));
  // One activity appears once: what is due comes first, and only the rest is repeated under a later heading.
  const assigned = without(recentAssignments);
  const updated = without(recentUpdates);
  const canFinish = canWrite(ctx, "activities.update") && fieldAccess(ctx, "activity", "status") === "edit";
  const filled = (result: Result | null) => Boolean(result && (result.error || result.data?.length));
  const entries = (result: Result, options: { href?: string; late?: boolean; closed?: boolean } = {}) =>
    result.error ? (
      <ErrorState title={t("loadError")} />
    ) : (
      <>
        <ul className="divide-y divide-border">
          {(result.data ?? []).map((row) => (
            <li key={row.id} className="flex items-start gap-x-2 py-2">
              {canFinish && !options.closed ? <CompleteTick id={row.id} subject={row.subject} /> : null}
              <div className="flex min-w-0 flex-1 flex-col gap-x-4 py-1 sm:flex-row sm:items-baseline sm:justify-between">
                <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                  <Link
                    href={`/app/activities/${row.id}`}
                    className="min-w-0 text-sm font-medium break-words hover:text-primary focus-visible:underline"
                  >
                    <bdi>{row.subject}</bdi>
                  </Link>
                  {!options.closed && justAssigned.has(row.id) ? <Badge tone="blue">{t("newForYou")}</Badge> : null}
                </span>
                {row.due_at ? (
                  <time
                    className={cn("shrink-0 text-13 tabular-nums", options.late ? "text-danger" : "text-muted")}
                    dateTime={row.due_at}
                  >
                    {formatDateTime(row.due_at, locale, ctx.organization.timezone)}
                  </time>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
        {(result.count ?? 0) > limit ? (
          <p className="mt-2 text-13 text-muted">{t(options.href ? "more" : "recentLatest", { limit })}</p>
        ) : null}
      </>
    );
  const section = (
    title: string,
    result: Result | null,
    options: { href?: string; late?: boolean; closed?: boolean } = {},
  ) =>
    result && filled(result) ? (
      <section key={title} className="px-5 py-4">
        <div className="mb-1 flex min-h-9 flex-wrap items-center justify-between gap-x-3">
          <h2 className={cn("text-sm font-semibold", options.late && "text-danger")}>
            {title}
            {result.error || result.count === null ? null : (
              <span className="ms-2 font-normal text-muted">{result.count}</span>
            )}
          </h2>
          {options.href ? (
            <Link href={options.href} className={buttonClass("ghost", "sm")}>
              {t("viewAll")}
            </Link>
          ) : null}
        </div>
        {entries(result, options)}
      </section>
    ) : null;
  const waiting = [overdue, today, noDue, assigned].some(filled);
  const history = [completedToday, updated].some(filled);
  return (
    <OptimusCreateFrame
      hero
      title={nav("myDay")}
      description={
        (name ? overview("greetingName", { greeting, name }) : greeting) +
        " · " +
        t("summary", { day, timezone: ctx.organization.timezone })
      }
      actions={
        <div className="flex max-w-full scrollbar-thin items-center gap-2 max-sm:overflow-x-auto max-sm:pb-1 sm:flex-wrap sm:justify-end max-sm:[&>*]:shrink-0">
          <Link href="/app/activities?who=mine" className={buttonClass("outline", "sm")}>
            {nav("activities")}
          </Link>
          <Link href="/app/activities?who=mine&view=tasks" className={buttonClass("outline", "sm")}>
            {taskCopy("tasks")}
          </Link>
          {availableDocumentKinds(ctx).length ? (
            <Link href="/app/documents" className={buttonClass("outline", "sm")}>
              {td("title")}
            </Link>
          ) : null}
          {performance.data === true && !performance.error ? (
            <Link href="/app/performance" className={buttonClass("outline", "sm")}>
              {tp("title")}
            </Link>
          ) : null}
          {hasModule(ctx, "calendar") && can(ctx, "calendar.read") ? (
            <Link href="/app/calendar" className={buttonClass("outline", "sm")}>
              {nav("calendar")}
            </Link>
          ) : null}
        </div>
      }
    >
      {shortcuts.length ? (
        <nav
          aria-label={overview("quickCreate")}
          className="flex scrollbar-thin items-center gap-2 max-sm:overflow-x-auto max-sm:pb-1 sm:flex-wrap max-sm:[&>*]:shrink-0"
        >
          <span className="me-1 text-13 text-muted">{overview("quickCreate")}</span>
          {shortcuts.map((s) => (
            <Link key={s.key} href={s.href} className={buttonClass("outline", "sm")}>
              {s.label}
            </Link>
          ))}
        </nav>
      ) : null}
      <div className="grid min-w-0 items-start gap-4 xl:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="min-w-0 space-y-4">
          <Card className="divide-y divide-border">
            {waiting ? null : (
              <div className="px-5 py-4">
                <EmptyState compact title={t("allDone")} />
              </div>
            )}
            {section(t("overdue"), overdue, { href: "/app/activities?who=mine&due=overdue", late: true })}
            {section(t("today"), today, { href: "/app/activities?who=mine&due=today" })}
            {section(t("noDueTasks"), noDue, { href: "/app/activities?who=mine&view=tasks&due=no-date" })}
            {section(t("recentAssignments"), assigned)}
            <section className="px-5 py-4">
              <div className="mb-1 flex flex-wrap items-center justify-between gap-x-3">
                <h2 className="text-sm font-semibold">{t("upcoming")}</h2>
                <LinkTabs
                  className="-my-2 mb-0 border-b-0"
                  active={range}
                  tabs={[
                    { key: "tomorrow", label: t("tomorrow"), href: "/app/my-day" },
                    { key: "week", label: t("nextSeven"), href: "/app/my-day?upcoming=week" },
                  ]}
                />
              </div>
              {filled(upcoming) ? (
                entries(upcoming, { href: "/app/activities?who=mine&due=" + range })
              ) : (
                <p className="py-2 text-sm text-muted">{t("empty")}</p>
              )}
            </section>
          </Card>
          {history ? (
            <Disclosure label={t("history")}>
              <Card className="divide-y divide-border">
                {section(t("completedToday"), completedToday, {
                  href: "/app/activities?who=mine&due=completed-today",
                  closed: true,
                })}
                {section(t("recentUpdates"), updated)}
              </Card>
            </Disclosure>
          ) : null}
        </div>
        <div className="min-w-0 space-y-4">
          <MyDayOverview ctx={ctx} locale={locale} />
          <PriorityCustomers ctx={ctx} />
        </div>
      </div>
    </OptimusCreateFrame>
  );
}
