import { getTranslations } from "next-intl/server";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { EmptyState, ErrorState } from "@/components/ui/feedback";
import { StatusBadge } from "@/components/ui/badge";
import { Link } from "@/i18n/navigation";
import { createClient } from "@/lib/supabase/server";
import { formatDateTime } from "@/lib/utils";
import type { WorkspaceContext } from "@/lib/permissions";
import { PIPELINE_HISTORY_LIMIT, pipelineHistorySnapshot, pipelineHistoryTarget } from "./pipeline-history-model";
export async function PipelineHistory({
  ctx,
  pipelineId,
  locale,
  stages,
}: {
  ctx: WorkspaceContext;
  pipelineId: string;
  locale: string;
  stages: { id: string; label: string }[];
}) {
  const target = pipelineHistoryTarget(ctx, pipelineId);
  if (!target) return null;
  const t = await getTranslations("workspacePipelineHistory"),
    h = await getTranslations("workspaceDealStageHistory"),
    d = await getTranslations("deals");
  const db = await createClient();
  const { data, error } = await db
    .from("deal_stage_history")
    .select("id,deal_id,from_stage_id,to_stage_id,to_status,changed_at,deals!inner(id,name,pipeline_id,deleted_at)")
    .eq("organization_id", target.organizationId)
    .eq("deals.organization_id", target.organizationId)
    .eq("deals.pipeline_id", target.id)
    .is("deals.deleted_at", null)
    .order("changed_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(PIPELINE_HISTORY_LIMIT + 1);
  const snapshot = error ? null : pipelineHistorySnapshot(data, target.id);
  const names = new Map(stages.map((s) => [s.id, s.label]));
  return (
    <Card className="min-w-0">
      <CardHeader title={t("title")} description={t("description")} />
      <CardBody>
        {!snapshot ? (
          <ErrorState title={h("unavailable")} />
        ) : !snapshot.rows.length ? (
          <EmptyState title={h("empty")} />
        ) : (
          <>
            {snapshot.limited && (
              <p className="mb-2 text-xs text-muted">{h("limited", { count: PIPELINE_HISTORY_LIMIT })}</p>
            )}
            <ul className="divide-y divide-border">
              {snapshot.rows.map((row) => (
                <li key={row.id} className="flex min-w-0 flex-wrap justify-between gap-2 py-3">
                  <div className="min-w-0 space-y-1">
                    <Link
                      className="block text-sm font-medium break-words hover:text-primary"
                      href={`/app/deals/${row.deal_id}`}
                    >
                      {row.deals.name}
                    </Link>
                    <p className="text-sm text-muted">
                      {h("transition", {
                        from: row.from_stage_id ? (names.get(row.from_stage_id) ?? h("unknownStage")) : h("initial"),
                        to: names.get(row.to_stage_id) ?? h("unknownStage"),
                      })}
                    </p>
                    <StatusBadge status={row.to_status} label={d(row.to_status)} />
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
