import { getTranslations } from "next-intl/server";
import { z } from "zod";
import { buttonClass } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { ErrorState } from "@/components/ui/feedback";
import { authorizeWorkspaceNotificationLinks } from "@/features/shell/workspace-notification-links";
import { Meter } from "@/components/ui/figures";
import { goalList } from "@/features/reports/workspace-goal-model";
import { notificationText } from "@/features/shell/notification-title";
import { readWorkspaceInboxDisplay } from "@/features/shell/workspace-inbox-display-read";
import { Link } from "@/i18n/navigation";
import { can, canWrite, hasModule, type WorkspaceContext } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { formatCurrency, formatDate, formatDateTime, formatNumber } from "@/lib/utils";

const approvals = z.object({
  more: z.boolean(),
  rows: z.array(
    z.object({
      id: z.uuid(),
      quotation_id: z.uuid(),
      version_id: z.uuid(),
      quote_number: z.string(),
      title: z.string().nullable(),
      can_open: z.boolean(),
    }),
  ),
});
const amount = z
  .string()
  .regex(/^[0-9]+(?:\.[0-9]+)?$/)
  .nullable();
const target = z.object({
  currency: z.string().regex(/^[A-Z]{3}$/),
  target: amount,
  achieved: amount,
  percentage: amount,
});
const shown = 5;

/** Personal summary cards for My Day. Each card reads only what the caller may already open elsewhere. */
export async function MyDayOverview({ ctx, locale }: { ctx: WorkspaceContext; locale: string }) {
  const t = await getTranslations("myDayOverview");
  const db = await createClient();
  const org = ctx.organization.id;
  const reviews = hasModule(ctx, "quotations") && can(ctx, "quotations.read") && canWrite(ctx, "quotations.approve");
  const preference = await readWorkspaceInboxDisplay(org);
  let inbox = db
    .from("notifications")
    .select("id,title,link,created_at", { count: "exact" })
    .eq("organization_id", org)
    .eq("user_id", ctx.userId)
    .is("read_at", null);
  if (preference.excludedTypes) inbox = inbox.not("type", "in", preference.excludedTypes);
  const [pending, unread, goal, goalRows] = await Promise.all([
    reviews ? db.rpc("workspace_approval_inbox_page", { p_org: org, p_view: "pending", p_page: 1 }) : null,
    inbox.order("created_at", { ascending: false }).order("id", { ascending: false }).limit(shown),
    can(ctx, "deals.read") ? db.rpc("workspace_personal_sales_target", { p_org: org }) : null,
    db.rpc("workspace_goals", { p_org: org }),
  ]);
  const goalData = goalList.safeParse(goalRows.error ? null : goalRows.data);
  const goals = goalData.success ? goalData.data.rows.filter((row) => row.mine && row.state === "current") : [];
  const tg = await getTranslations("workspaceGoals");
  const queue = approvals.safeParse(pending?.error ? null : pending?.data);
  const notices = await authorizeWorkspaceNotificationLinks(ctx, unread.data ?? []);
  const progress = target.safeParse(goal?.error ? null : goal?.data);
  const money = (value: string | null, currency: string, empty: string) =>
    value === null ? empty : formatCurrency(value, currency, locale);
  const percent = progress.success && progress.data.percentage !== null ? Number(progress.data.percentage) : null;
  const amountOf = (value: string, currency: string | null) =>
    currency ? formatCurrency(value, currency, locale) : formatNumber(Number(value), locale);
  const salesTarget = progress.success && progress.data.target !== null;
  // A box with nothing in it only pushes the work further away.
  return (
    <div className="grid gap-4 empty:hidden md:grid-cols-2 xl:grid-cols-1">
      {reviews && (!queue.success || queue.data.rows.length) ? (
        <Card>
          <CardHeader
            title={t("approvals")}
            description={
              queue.success
                ? queue.data.more
                  ? t("waitingMore", { count: queue.data.rows.length })
                  : t("waiting", { count: queue.data.rows.length })
                : undefined
            }
            actions={
              <Link href="/app/approvals?view=pending" className={buttonClass("ghost", "sm")}>
                {t("viewAll")}
              </Link>
            }
          />
          <CardBody>
            {!queue.success ? (
              <ErrorState title={t("approvalsError")} />
            ) : (
              <ul className="divide-y divide-border">
                {queue.data.rows.slice(0, shown).map((row) => {
                  const label = (
                    <>
                      <bdi>{row.quote_number}</bdi>
                      {row.title ? " · " + row.title : ""}
                    </>
                  );
                  return (
                    <li key={row.id} className="py-2 text-sm font-medium break-words">
                      {row.can_open ? (
                        <Link
                          href={`/app/quotations/${row.quotation_id}?version=${row.version_id}`}
                          className="block hover:text-primary focus-visible:underline"
                        >
                          {label}
                        </Link>
                      ) : (
                        label
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </CardBody>
        </Card>
      ) : null}
      {unread.error || notices.length ? (
        <Card>
          <CardHeader
            title={t("notifications")}
            description={unread.error || unread.count === null ? undefined : t("unread", { count: unread.count })}
            actions={
              <Link href="/app/notifications?read=unread" className={buttonClass("ghost", "sm")}>
                {t("viewAll")}
              </Link>
            }
          />
          <CardBody>
            {unread.error ? (
              <ErrorState title={t("notificationsError")} />
            ) : (
              <ul className="divide-y divide-border">
                {notices.map((row) => (
                  <li key={row.id} className="py-2 text-sm">
                    {row.link ? (
                      <Link
                        href={row.link}
                        className="block font-medium break-words hover:text-primary focus-visible:underline"
                      >
                        {notificationText(row.title, locale)}
                      </Link>
                    ) : (
                      <p className="font-medium break-words">{notificationText(row.title, locale)}</p>
                    )}
                    <time className="text-xs text-muted" dateTime={row.created_at}>
                      {formatDateTime(row.created_at, locale, ctx.organization.timezone)}
                    </time>
                  </li>
                ))}
              </ul>
            )}
          </CardBody>
        </Card>
      ) : null}
      {salesTarget || goals.length ? (
        <Card>
          <CardHeader
            title={t(goals.length ? "goals" : "target")}
            actions={
              <Link href="/app/performance" className={buttonClass("ghost", "sm")}>
                {t("details")}
              </Link>
            }
          />
          <CardBody className="space-y-5">
            {progress.success && salesTarget ? (
              <div className="space-y-3">
                {goals.length ? <p className="text-sm font-medium">{t("target")}</p> : null}
                <p className="text-sm">
                  {t("targetProgress", {
                    achieved: money(progress.data.achieved, progress.data.currency, t("restricted")),
                    target: money(progress.data.target, progress.data.currency, t("restricted")),
                  })}
                </p>
                {percent !== null ? (
                  <>
                    <progress
                      className="h-2 w-full accent-primary"
                      max={100}
                      value={Math.min(percent, 100)}
                      aria-label={t("target")}
                    />
                    <p className="tabular text-lg font-semibold">
                      {new Intl.NumberFormat(locale, { style: "percent", maximumFractionDigits: 1 }).format(
                        percent / 100,
                      )}
                    </p>
                  </>
                ) : null}
              </div>
            ) : null}
            {goals.map((row) => (
              <div key={row.id} className="space-y-1.5">
                <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                  <p className="text-sm font-medium">{tg(`metric.${row.metric}`)}</p>
                  <p className="tabular text-sm">
                    {row.achieved === null
                      ? tg("targetOnly", { target: amountOf(row.target, row.currency) })
                      : t("goalProgress", {
                          achieved: amountOf(row.achieved, row.currency),
                          target: amountOf(row.target, row.currency),
                        })}
                  </p>
                </div>
                {row.percentage !== null ? (
                  <Meter label={tg(`metric.${row.metric}`)} percent={Number(row.percentage)} />
                ) : null}
                <p className="text-xs text-muted">{t("goalUntil", { date: formatDate(row.ends_on, locale) })}</p>
              </div>
            ))}
          </CardBody>
        </Card>
      ) : null}
    </div>
  );
}
