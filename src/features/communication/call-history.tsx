import { Pagination } from "@/components/data-table/pagination";
import { AdminListToolbar } from "@/components/platform/admin-list-controls";
import { OptimusTable } from "@/components/platform/optimus-table";
import { buttonClass } from "@/components/ui/button";
import { ErrorState } from "@/components/ui/feedback";
import { Link } from "@/i18n/navigation";
import { escapeSearch, type SearchParams } from "@/lib/list-params";
import { activityOwnerOptions } from "@/features/crm/lookups";
import { LogCall } from "./log-call";
import { can, canWrite, type WorkspaceContext } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { formatDateTime } from "@/lib/utils";
import type { ActivityRow } from "@/features/activities/activity-row";
import { getTranslations } from "next-intl/server";
import { callDirections, parseCallHistory } from "./call-history-model";

export async function CallHistory({
  ctx,
  params,
  locale,
}: {
  ctx: WorkspaceContext;
  params: SearchParams;
  locale: string;
}) {
  if (!can(ctx, "communication.read") || !can(ctx, "activities.read")) return null;
  const [t, tc, ta, te] = await Promise.all([
    getTranslations("communication"),
    getTranslations("common"),
    getTranslations("activities"),
    getTranslations("errors"),
  ]);
  const list = parseCallHistory(params);
  const supabase = await createClient();
  let query = supabase
    .rpc("workspace_activity_rows", { p_org: ctx.organization.id, p_type: "call" }, { get: true, count: "exact" })
    .select("id,subject,direction,duration_minutes,completed_at,created_at")
    .eq("status", "completed");
  if (list.mine) query = query.eq("owner_id", ctx.userId);
  if (list.directionFilter === "unspecified") query = query.is("direction", null);
  else if (list.directionFilter) query = query.eq("direction", list.directionFilter);
  if (list.q) query = query.ilike("subject", `%${escapeSearch(list.q)}%`);
  const {
    data: read,
    error,
    count,
  } = await query
    .order("completed_at", { ascending: false, nullsFirst: false })
    .order("created_at", { ascending: false })
    .order("id")
    .range(list.from, list.to);
  if (error) return <ErrorState title={te("errorTitle")} body={t("callHistoryUnavailable")} />;
  const data = read as ActivityRow[] | null;
  const total = count ?? 0;
  const numbers = new Intl.NumberFormat(locale);
  const filterLabels = {
    inbound: ta("inbound"),
    outbound: ta("outbound"),
    unspecified: t("callDirectionUnknown"),
  };
  return (
    <section aria-label={t("callHistory")}>
      <p className="mb-4 text-sm text-muted">{t("callHistoryDescription")}</p>
      <OptimusTable
        adjustable
        allowCards
        id="workspace-communication-calls"
        labels={{
          columns: tc("tableColumns"),
          reset: tc("reset"),
          empty: t(total ? "callHistoryPageEmpty" : "callHistoryEmpty"),
        }}
        toolbar={
          <AdminListToolbar
            filters={[
              {
                key: "direction",
                label: ta("direction"),
                options: callDirections.map((value) => ({ value, label: filterLabels[value] })),
              },
              { key: "mine", label: t("callOwnership"), options: [{ value: "me", label: ta("mine") }] },
            ]}
            resultCount={total}
          >
            {canWrite(ctx, "activities.create") ? <LogCall owners={await activityOwnerOptions(ctx)} /> : null}
            <Link href="/app/activities" className={buttonClass("outline", "sm")}>
              {t("callOpenActivities")}
            </Link>
          </AdminListToolbar>
        }
        columns={[
          { key: "subject", label: t("subject"), required: true },
          { key: "when", label: t("callLoggedAt") },
          { key: "direction", label: ta("direction") },
          { key: "duration", label: ta("duration") },
        ]}
        rows={(data ?? []).map((row) => {
          const recordedAt = row.completed_at ?? row.created_at;
          return {
            key: row.id,
            cells: {
              subject: <bdi className="block max-w-sm font-medium break-words whitespace-normal">{row.subject}</bdi>,
              when: <time dateTime={recordedAt}>{formatDateTime(recordedAt, locale, ctx.organization.timezone)}</time>,
              direction:
                row.direction === "inbound"
                  ? filterLabels.inbound
                  : row.direction === "outbound"
                    ? filterLabels.outbound
                    : filterLabels.unspecified,
              duration: row.duration_minutes === null ? t("callDurationUnknown") : numbers.format(row.duration_minutes),
            },
          };
        })}
        footer={total > 0 ? <Pagination page={list.page} pageSize={list.pageSize} total={total} /> : undefined}
      />
    </section>
  );
}
