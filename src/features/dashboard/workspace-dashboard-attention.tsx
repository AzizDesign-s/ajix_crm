import "server-only";
import { getTranslations } from "next-intl/server";
import { z } from "zod";
import { buttonClass } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { notificationText } from "@/features/shell/notification-title";
import { authorizeWorkspaceNotificationLinks } from "@/features/shell/workspace-notification-links";
import { readWorkspaceInboxDisplay } from "@/features/shell/workspace-inbox-display-read";
import { PanelRows, PanelTitle } from "./workspace-panel-parts";
import { Link } from "@/i18n/navigation";
import { can, type WorkspaceContext } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { formatDateTime } from "@/lib/utils";

const inbox = z.object({
  more: z.boolean(),
  rows: z.array(
    z.object({
      id: z.uuid(),
      quotation_id: z.uuid(),
      quote_number: z.string(),
      title: z.string().nullable(),
      at: z.string().nullable(),
      can_open: z.boolean(),
    }),
  ),
});

/** Quotations waiting for this person's decision, never someone else's queue. */
export async function WorkspaceDashboardApprovals({ ctx, locale }: { ctx: WorkspaceContext; locale: string }) {
  if (!can(ctx, "quotations.read") || !can(ctx, "quotations.approve")) return null;
  const t = await getTranslations("workspaceDashboardWidgets");
  const { data, error } = await (
    await createClient()
  ).rpc("workspace_approval_inbox", { p_org: ctx.organization.id, p_view: "pending" });
  const parsed = inbox.safeParse(error ? null : data);
  return (
    <Card>
      <CardHeader
        title={<PanelTitle>{t("approvals")}</PanelTitle>}
        actions={
          <Link href="/app/approvals" className={buttonClass("outline", "sm")}>
            {t("viewAll")}
          </Link>
        }
      />
      <CardBody>
        {!parsed.success ? (
          <p role="status" className="text-sm text-muted">
            {t("unavailable")}
          </p>
        ) : parsed.data.rows.length ? (
          <ul className="divide-y divide-border">
            <PanelRows fallback={5}>
              {parsed.data.rows.slice(0, 10).map((row) => (
                <li key={row.id} className="flex flex-wrap justify-between gap-2 py-2 text-sm">
                  {row.can_open ? (
                    <Link href={"/app/quotations/" + row.quotation_id} className="font-medium hover:underline">
                      <bdi>{row.title ? row.quote_number + " · " + row.title : row.quote_number}</bdi>
                    </Link>
                  ) : (
                    <bdi>{row.quote_number}</bdi>
                  )}
                  <span className="text-xs text-muted">
                    {formatDateTime(row.at, locale, ctx.organization.timezone)}
                  </span>
                </li>
              ))}
            </PanelRows>
          </ul>
        ) : (
          <p className="text-sm text-muted">{t("noApprovals")}</p>
        )}
      </CardBody>
    </Card>
  );
}

export async function WorkspaceDashboardNotifications({ ctx, locale }: { ctx: WorkspaceContext; locale: string }) {
  const [t, db, preference] = await Promise.all([
    getTranslations("workspaceDashboardWidgets"),
    createClient(),
    readWorkspaceInboxDisplay(ctx.organization.id),
  ]);
  let query = db
    .from("notifications")
    .select("id, title, link, created_at", { count: "exact" })
    .eq("user_id", ctx.userId)
    .eq("organization_id", ctx.organization.id)
    .is("read_at", null);
  if (preference.excludedTypes) query = query.not("type", "in", preference.excludedTypes);
  const { data, error, count } = await query.order("created_at", { ascending: false }).limit(10);
  const rows = await authorizeWorkspaceNotificationLinks(ctx, data ?? []);
  return (
    <Card>
      <CardHeader
        title={<PanelTitle>{t("notifications")}</PanelTitle>}
        description={error ? undefined : t("unread", { count: count ?? 0 })}
        actions={
          <Link href="/app/notifications" className={buttonClass("outline", "sm")}>
            {t("viewAll")}
          </Link>
        }
      />
      <CardBody>
        {error ? (
          <p role="status" className="text-sm text-muted">
            {t("unavailable")}
          </p>
        ) : rows.length ? (
          <ul className="divide-y divide-border">
            <PanelRows fallback={5}>
              {rows.map((row) => (
                <li key={row.id} className="py-2 text-sm">
                  {row.link ? (
                    <Link href={row.link} className="font-medium hover:underline">
                      <bdi>{notificationText(row.title, locale)}</bdi>
                    </Link>
                  ) : (
                    <bdi>{notificationText(row.title, locale)}</bdi>
                  )}
                  <p className="text-xs text-muted">
                    {formatDateTime(row.created_at, locale, ctx.organization.timezone)}
                  </p>
                </li>
              ))}
            </PanelRows>
          </ul>
        ) : (
          <p className="text-sm text-muted">{t("noNotifications")}</p>
        )}
      </CardBody>
    </Card>
  );
}
