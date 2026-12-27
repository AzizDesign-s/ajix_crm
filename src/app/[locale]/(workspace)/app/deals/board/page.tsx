import { PipelineHistory } from "@/features/deals/pipeline-history";
import { PipelineInsight } from "@/features/deals/pipeline-insight";
import { insightPeriod } from "@/features/deals/pipeline-insight-model";
import {
  OptimusCommercialHeader as PageHeader,
  OptimusCommercialScreen,
} from "@/features/platform/optimus-commercial-ui";
import { List, Plus } from "lucide-react";
import { closedStages } from "@/features/deals/stage-access-read";
import { getTranslations } from "next-intl/server";
import type { KanbanColumn } from "@/components/kanban/kanban-board";
import { buttonClass } from "@/components/ui/button";
import { EmptyState, ErrorState } from "@/components/ui/feedback";
import { WorkspaceBoardFallback } from "@/features/crm/workspace-board-fallback";
import { needsSafeDirectory } from "@/features/crm/workspace-safe-directory-model";
import { LinkTabs } from "@/components/ui/page-header";
import { readBranchPipelines, startingPipeline } from "@/features/branches/branch-pipelines";
import { getPipelines, localizedName, memberNameMap } from "@/features/crm/lookups";
import { DealBoard } from "@/features/deals/components";
import { Link } from "@/i18n/navigation";
import { requirePermission } from "@/lib/auth/workspace";
import { first, type SearchParams } from "@/lib/list-params";
import { canWrite } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { formatDate, daysAgoIso } from "@/lib/utils";

export async function generateMetadata() {
  const t = await getTranslations("nav");
  return { title: t("pipeline") };
}

export default async function DealBoardPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<SearchParams>;
}) {
  const { locale } = await params;
  const ctx = await requirePermission("deals.read");
  if (needsSafeDirectory(ctx))
    return <WorkspaceBoardFallback ctx={ctx} entity="deals" page={(await searchParams).projectionPage} />;
  const t = await getTranslations("deals");
  const board = await getTranslations("workspaceKanban");
  const tn = await getTranslations("nav");
  const orgId = ctx.organization.id;
  const [pipelines, names] = await Promise.all([getPipelines(orgId), memberNameMap(orgId)]);
  const requested = first((await searchParams).pipeline);
  const pipeline = startingPipeline(pipelines, requested, (await readBranchPipelines(orgId))?.mine);
  if (!pipeline) return <EmptyState title={t("emptyTitle")} body={t("emptyBody")} />;

  const supabase = await createClient();
  const since = daysAgoIso(30);
  const { data: deals, error } = await supabase
    .from("deals")
    .select(
      "id, name, value, currency, stage_id, status, owner_id, expected_close_date, won_at, lost_at, companies(name)",
    )
    .eq("organization_id", orgId)
    .eq("pipeline_id", pipeline.id)
    .is("deleted_at", null)
    .or(`status.eq.open,won_at.gte.${since},lost_at.gte.${since}`)
    .order("updated_at", { ascending: false })
    .limit(600);

  if (error) return <ErrorState title={board("unavailable")} body={board("retry")} />;
  if (!pipeline.stages.length) return <ErrorState title={board("noColumns")} body={board("configuration")} />;
  const closed = await closedStages(orgId);
  const noEntry = (await getTranslations("stageAccess"))("closed");
  const columns: KanbanColumn[] = pipeline.stages.map((s) => {
    const items = (deals ?? []).filter((d) => d.stage_id === s.id);
    return {
      id: s.kind === "lost" ? `lost:${s.id}` : s.kind === "won" ? `won:${s.id}` : s.id,
      title: `${localizedName(s, locale)} · ${s.probability}%`,
      tone: s.kind === "won" ? "green" : s.kind === "lost" ? "red" : s.color,
      currency: ctx.organization.currency,
      ...(closed.includes(s.id) ? { noEntry } : {}),

      items: items.map((d) => ({
        id: d.id,
        title: d.name,
        subtitle: (d.companies as unknown as { name: string } | null)?.name ?? null,
        href: `/app/deals/${d.id}`,
        owner: d.owner_id ? names.get(d.owner_id) : null,
        value: Number(d.value),
        currency: d.currency,
        meta: d.expected_close_date ? formatDate(d.expected_close_date, locale) : null,
      })),
    };
  });

  return (
    <OptimusCommercialScreen>
      <PageHeader
        area="analytics"
        title={tn("pipeline")}
        description={t("kanbanHint")}
        actions={
          <>
            <Link href="/app/deals" className={buttonClass("outline")}>
              <List />
              {t("title")}
            </Link>
            {canWrite(ctx, "deals.create") ? (
              <Link href={`/app/deals/new?pipeline=${pipeline.id}`} className={buttonClass("primary")}>
                <Plus />
                {t("new")}
              </Link>
            ) : null}
          </>
        }
      />
      {pipelines.length > 1 ? (
        <LinkTabs
          active={pipeline.id}
          tabs={pipelines.map((p) => ({ key: p.id, label: p.name, href: `/app/deals/board?pipeline=${p.id}` }))}
        />
      ) : null}
      <DealBoard columns={columns} readOnly={!canWrite(ctx, "deals.update")} />
      <PipelineInsight
        org={orgId}
        pipeline={pipeline.id}
        days={insightPeriod(first((await searchParams).days))}
        locale={locale}
      />
      <PipelineHistory
        ctx={ctx}
        pipelineId={pipeline.id}
        locale={locale}
        stages={pipelines.flatMap((p) => p.stages.map((s) => ({ id: s.id, label: localizedName(s, locale) })))}
      />
    </OptimusCommercialScreen>
  );
}
