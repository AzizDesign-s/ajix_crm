import { getTranslations } from "next-intl/server";
import { Card, CardHeader, CardBody } from "@/components/ui/card";
import { EmptyState, ErrorState } from "@/components/ui/feedback";
import { StatusBadge } from "@/components/ui/badge";
import { getAllPipelines, localizedName, memberNameMap } from "@/features/crm/lookups";
import { createClient } from "@/lib/supabase/server";
import { formatDateTime } from "@/lib/utils";
import type { WorkspaceContext } from "@/lib/permissions";
import { DEAL_STAGE_HISTORY_LIMIT, dealStageHistoryTarget, dealStageHistorySnapshot } from "./deal-stage-history-model";
export async function DealStageHistory({ ctx, id, locale }: { ctx: WorkspaceContext; id: string; locale: string }) {
  const target = dealStageHistoryTarget(ctx, id);
  if (!target) return null;
  const t = await getTranslations("workspaceDealStageHistory");
  const deals = await getTranslations("deals");
  const db = await createClient();
  // Existing authenticated deal-parent RLS plus exact organization and record.
  const { data, error } = await db
    .from("deal_stage_history")
    .select("id,from_stage_id,to_stage_id,to_status,changed_by,changed_at")
    .eq("organization_id", target.organizationId)
    .eq("deal_id", target.id)
    .order("changed_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(DEAL_STAGE_HISTORY_LIMIT + 1);
  const result = error ? null : dealStageHistorySnapshot(data);
  const [pipelines, names] = result?.rows.length
    ? await Promise.all([getAllPipelines(target.organizationId), memberNameMap(target.organizationId)])
    : [[], new Map<string, string>()];
  const stages = new Map(pipelines.flatMap((p) => p.stages.map((s) => [s.id, localizedName(s, locale)] as const)));
  return (
    <Card className="min-w-0">
      <CardHeader title={t("title")} description={t("description")} />
      <CardBody>
        {!result ? (
          <ErrorState title={t("unavailable")} />
        ) : !result.rows.length ? (
          <EmptyState title={t("empty")} />
        ) : (
          <>
            {result.limited && (
              <p className="mb-2 text-xs text-muted">{t("limited", { count: DEAL_STAGE_HISTORY_LIMIT })}</p>
            )}
            <ul className="divide-y divide-border">
              {result.rows.map((row) => (
                <li key={row.id} className="flex min-w-0 flex-wrap items-start justify-between gap-2 py-3">
                  <div className="min-w-0 space-y-1">
                    <p className="text-sm font-medium [overflow-wrap:anywhere]">
                      {t("transition", {
                        from: row.from_stage_id ? (stages.get(row.from_stage_id) ?? t("unknownStage")) : t("initial"),
                        to: stages.get(row.to_stage_id) ?? t("unknownStage"),
                      })}
                    </p>
                    <StatusBadge status={row.to_status} label={deals(row.to_status)} />
                    <p className="text-xs text-muted">
                      {row.changed_by ? (names.get(row.changed_by) ?? t("unknownActor")) : t("system")}
                    </p>
                  </div>
                  <time dateTime={row.changed_at} className="text-xs text-muted">
                    {formatDateTime(row.changed_at, locale, ctx.organization.timezone)}
                  </time>
                </li>
              ))}
            </ul>
          </>
        )}
      </CardBody>
    </Card>
  );
}
