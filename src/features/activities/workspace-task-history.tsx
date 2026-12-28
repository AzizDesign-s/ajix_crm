import "server-only";
import { getTranslations } from "next-intl/server";
import { Card, CardHeader, CardBody } from "@/components/ui/card";
import { EmptyState, ErrorState } from "@/components/ui/feedback";
import { createClient } from "@/lib/supabase/server";
import { formatDateTime } from "@/lib/utils";
import type { WorkspaceContext } from "@/lib/permissions";
import { canShowTaskHistory, taskHistoryLimit, taskHistorySnapshot } from "./workspace-task-history-model";

export async function WorkspaceTaskHistory({ ctx, id, locale }: { ctx: WorkspaceContext; id: string; locale: string }) {
  if (!canShowTaskHistory(ctx)) return null;
  const [db, t, status] = await Promise.all([
    createClient(),
    getTranslations("workspaceTaskHistory"),
    getTranslations("activities.statuses"),
  ]);
  const r = await db.rpc("workspace_task_history", { p_org: ctx.organization.id, p_activity: id });
  if (r.error?.code === "42501") return null;
  const history = r.error ? null : taskHistorySnapshot(r.data);
  const date = (value: string) => (
    <time dateTime={value} className="text-xs text-muted">
      {formatDateTime(value, locale, ctx.organization.timezone)}
    </time>
  );
  return (
    <Card className="min-w-0">
      <CardHeader title={t("title")} description={t("description")} />
      <CardBody>
        {!history ? (
          <ErrorState title={t("unavailable")} />
        ) : (
          <>
            {history.limited ? (
              <p className="mb-2 text-xs text-muted">{t("limited", { count: taskHistoryLimit })}</p>
            ) : null}
            {history.events.length || history.createdAt ? (
              <ul className="divide-y divide-border">
                {history.events.map((e) => (
                  <li key={e.id} className="flex flex-wrap justify-between gap-2 py-3">
                    <div className="min-w-0 space-y-1">
                      <p className="text-sm font-medium">{t("updated")}</p>
                      <p className="text-xs text-muted">
                        {e.fields.map((field) => t("fields." + field)).join(locale === "ar" ? "، " : ", ")}
                      </p>
                      {e.from_status && e.to_status ? (
                        <p className="text-sm">
                          {t("transition", { from: status(e.from_status), to: status(e.to_status) })}
                        </p>
                      ) : null}
                    </div>
                    {date(e.at)}
                  </li>
                ))}
                {history.createdAt ? (
                  <li className="flex flex-wrap justify-between gap-2 py-3">
                    <p className="text-sm font-medium">{t("created")}</p>
                    {date(history.createdAt)}
                  </li>
                ) : null}
              </ul>
            ) : (
              <EmptyState compact title={t("empty")} />
            )}
          </>
        )}
      </CardBody>
    </Card>
  );
}
