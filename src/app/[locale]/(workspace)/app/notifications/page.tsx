import { readWorkspaceInboxDisplay } from "@/features/shell/workspace-inbox-display-read";
import { NotificationChoices } from "@/features/shell/notification-choices";
import { mutedCategories } from "@/features/shell/notification-choices-model";
import { WorkspaceUpcomingDelivery } from "@/features/shell/workspace-upcoming-delivery";
import { WorkspaceInboxFilter } from "@/features/shell/workspace-inbox-filter";
import { getTranslations } from "next-intl/server";
import { Button, buttonClass } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { EmptyState, ErrorState } from "@/components/ui/feedback";
import { PageHeader, LinkTabs } from "@/components/ui/page-header";
import { AdminListPagination } from "@/components/platform/admin-list-controls";
import { Disclosure } from "@/components/ui/disclosure";
import { NotificationIcon } from "@/features/shell/notification-icon";
import { groupNotices, notificationText } from "@/features/shell/notification-title";
import { MarkAllReadButton, MarkOneReadButton } from "@/features/shell/notification-actions";
import {
  workspaceNotificationCategory,
  workspaceInboxCategories,
  workspaceInboxCategory,
  workspaceInboxCategoryFilters,
} from "@/features/shell/workspace-notification-model";
import { authorizeWorkspaceNotificationLinks } from "@/features/shell/workspace-notification-links";
import { Link } from "@/i18n/navigation";
import { getWorkspace } from "@/lib/auth/workspace";
import { buildQueryString, first, parseListParams, type SearchParams } from "@/lib/list-params";
import { createClient } from "@/lib/supabase/server";
import { cn, formatDate, formatDateTime } from "@/lib/utils";

export async function generateMetadata() {
  const t = await getTranslations("notifications");
  return { title: t("title") };
}
export default async function NotificationsPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<SearchParams>;
}) {
  const { locale } = await params;
  const ctx = await getWorkspace();
  const t = await getTranslations("notifications");
  const c = await getTranslations("workspaceNotifications");
  const tc = await getTranslations("common");
  const errors = await getTranslations("errors");
  const sp = await searchParams;
  const rawRead = first(sp.read);
  const filter = rawRead === "unread" || rawRead === "read" ? rawRead : "all";
  const category = workspaceInboxCategory(first(sp.category));
  const paging = parseListParams(sp, { sortable: [], defaultSort: "created_at" });
  const db = await createClient();
  const base = () =>
    db
      .from("notifications")
      .select("id,title,body,link,read_at,created_at,type", { count: "exact" })
      .eq("organization_id", ctx.organization.id)
      .eq("user_id", ctx.userId);
  const preference = await readWorkspaceInboxDisplay(ctx.organization.id);
  let query = base();
  if (preference.excludedTypes) query = query.not("type", "in", preference.excludedTypes);
  for (const condition of workspaceInboxCategoryFilters(category)) {
    if (condition.exclude) query = query.not("type", condition.operator, condition.pattern);
    else if (condition.operator === "eq") query = query.eq("type", condition.pattern);
    else query = query.like("type", condition.pattern);
  }
  if (filter === "unread") query = query.is("read_at", null);
  if (filter === "read") query = query.not("read_at", "is", null);
  let unreadQuery = db
    .from("notifications")
    .select("id", { count: "exact", head: true })
    .eq("organization_id", ctx.organization.id)
    .eq("user_id", ctx.userId)
    .is("read_at", null);
  if (preference.excludedTypes) unreadQuery = unreadQuery.not("type", "in", preference.excludedTypes);
  const [visible, unread, delivery, choices] = await Promise.all([
    query.order("created_at", { ascending: false }).order("id", { ascending: false }).range(paging.from, paging.to),
    unreadQuery,
    db.rpc("workspace_upcoming_activity_preference", { p_org: ctx.organization.id }),
    db.rpc("workspace_notification_choices", { p_org: ctx.organization.id }),
  ]);
  const muted = mutedCategories.safeParse(choices.error ? null : choices.data);
  const rows = await authorizeWorkspaceNotificationLinks(ctx, visible.data ?? []);
  const zone = ctx.organization.timezone;
  const today = formatDate(new Date(), locale, zone);
  const days = new Map<string, typeof rows>();
  for (const row of rows) {
    const day = formatDate(row.created_at, locale, zone);
    days.set(day, [...(days.get(day) ?? []), row]);
  }

  return (
    <>
      <PageHeader
        title={t("title")}
        description={unread.error ? c("scope") : c("scope") + " · " + t("unread", { count: unread.count ?? 0 })}
        actions={
          <MarkAllReadButton organizationId={ctx.organization.id} disabled={Boolean(unread.error) || !unread.count} />
        }
      />
      <Disclosure label={c("settingsTitle")} className="mb-4">
        <div className="space-y-4 rounded-xl border border-border bg-surface p-4">
          {preference.unavailable ? (
            <p role="status" className="text-sm text-muted">
              {c("preferenceUnavailable")}
            </p>
          ) : (
            <WorkspaceInboxFilter key={ctx.organization.id} org={ctx.organization.id} hidden={preference.hidden} />
          )}
          {!delivery.error && typeof delivery.data === "boolean" ? (
            <WorkspaceUpcomingDelivery key={ctx.organization.id} org={ctx.organization.id} enabled={delivery.data} />
          ) : null}
          {muted.success ? (
            <NotificationChoices key={"choices:" + ctx.organization.id} org={ctx.organization.id} muted={muted.data} />
          ) : null}
        </div>
      </Disclosure>
      <LinkTabs
        active={filter}
        tabs={["all", "unread", "read"].map((key) => ({
          key,
          label: c(key as "all" | "read" | "unread"),
          href: "/app/notifications" + buildQueryString(sp, { read: key === "all" ? null : key, page: null }),
        }))}
      />
      <form method="get" className="mb-4 flex flex-wrap items-center gap-2">
        {filter === "all" ? null : <input type="hidden" name="read" value={filter} />}
        <input type="hidden" name="size" value={paging.pageSize} />
        <label className="flex min-w-0 flex-wrap items-center gap-2 text-sm">
          <span className="font-medium">{c("inboxCategory")}</span>
          <select
            name="category"
            defaultValue={category}
            key={category}
            className="h-10 max-w-full cursor-pointer rounded-lg border border-field bg-surface px-3"
          >
            {workspaceInboxCategories.map((value) => (
              <option key={value} value={value}>
                {c(value === "all" ? "allCategories" : value)}
              </option>
            ))}
          </select>
        </label>
        <Button type="submit" variant="outline">
          {c("applyCategory")}
        </Button>
        {category !== "all" ? (
          <Link
            className={buttonClass("ghost")}
            href={"/app/notifications" + buildQueryString(sp, { category: null, page: null })}
          >
            {c("clearCategory")}
          </Link>
        ) : null}
        {category !== "all" ? <p className="basis-full text-xs text-muted">{c("categoryScope")}</p> : null}
      </form>
      {visible.error ? (
        <ErrorState title={errors("errorTitle")} body={errors("errorBody")} />
      ) : (
        <Card>
          {rows.length === 0 ? (
            <EmptyState title={c(category === "all" ? "empty" : "categoryEmpty")} />
          ) : (
            [...days].map(([day, list]) => (
              <section key={day} className="border-b border-border last:border-b-0">
                <h2 className="bg-surface-muted/60 px-5 py-2 text-xs font-semibold text-muted">
                  {day === today ? tc("today") : day}
                </h2>
                <ul className="divide-y divide-border">
                  {groupNotices(list).map(({ row: first, more }) => {
                    const notice = (n: (typeof list)[number]) => {
                      const presentation = (
                        <>
                          <div className="flex flex-wrap items-center gap-2">
                            <p
                              className={cn("min-w-0 text-sm break-words", !n.read_at ? "font-semibold" : "text-muted")}
                            >
                              <bdi>{notificationText(n.title, locale)}</bdi>
                            </p>
                            {!n.read_at ? <span className="sr-only">{c("unread")}</span> : null}
                            <Badge>{c(workspaceNotificationCategory(n.type))}</Badge>
                          </div>
                          {n.body ? (
                            <p className="text-sm break-words text-muted">
                              <bdi>{notificationText(n.body, locale)}</bdi>
                            </p>
                          ) : null}
                          <time className="mt-1 block text-xs text-muted" dateTime={n.created_at}>
                            {formatDateTime(n.created_at, locale, ctx.organization.timezone)}
                          </time>
                        </>
                      );
                      return (
                        <div
                          key={n.id}
                          className={cn(
                            "flex flex-wrap items-start justify-between gap-x-3 gap-y-1 px-4 py-3.5 sm:flex-nowrap sm:px-5",
                            n.link && "transition-colors hover:bg-surface-muted/50",
                          )}
                        >
                          <NotificationIcon category={workspaceNotificationCategory(n.type)} unread={!n.read_at} />
                          {n.link ? (
                            <Link href={n.link} className="block min-w-0 flex-1 rounded-md">
                              {presentation}
                            </Link>
                          ) : (
                            <div className="min-w-0 flex-1">{presentation}</div>
                          )}
                          {!n.read_at ? (
                            <MarkOneReadButton
                              id={n.id}
                              title={notificationText(n.title, locale)}
                              organizationId={ctx.organization.id}
                            />
                          ) : null}
                        </div>
                      );
                    };
                    return (
                      <li key={first.id}>
                        {notice(first)}
                        {more.length ? (
                          <Disclosure
                            className="px-3 pb-3 sm:px-4"
                            label={
                              c("moreLikeThis", { count: more.length }) +
                              (more.some((n) => !n.read_at)
                                ? " · " + t("unread", { count: more.filter((n) => !n.read_at).length })
                                : "")
                            }
                          >
                            <ul className="divide-y divide-border rounded-xl border border-border">
                              {more.map((n) => (
                                <li key={n.id}>{notice(n)}</li>
                              ))}
                            </ul>
                          </Disclosure>
                        ) : null}
                      </li>
                    );
                  })}
                </ul>
              </section>
            ))
          )}
          {(visible.count ?? 0) > 0 ? (
            <AdminListPagination page={paging.page} pageSize={paging.pageSize} total={visible.count ?? 0} />
          ) : null}
        </Card>
      )}
    </>
  );
}
