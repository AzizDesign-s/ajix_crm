import { PageHeader } from "@/components/ui/page-header";
import { getTranslations } from "next-intl/server";
import { z } from "zod";
import { Avatar } from "@/components/ui/avatar";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Alert, EmptyState, ErrorState } from "@/components/ui/feedback";
import { reportingForest, type ReportingBranch } from "@/features/team/workspace-reporting-hierarchy";
import { WorkspaceHierarchyChart } from "@/features/team/workspace-hierarchy-chart";
import { first, type SearchParams } from "@/lib/list-params";
import { go } from "@/lib/auth/redirect";
import { getAccessSummary } from "@/lib/auth/session";
import { requirePermission } from "@/lib/auth/workspace";
import { can } from "@/lib/permissions";
import { SegmentedGroup, SegmentLink } from "@/components/ui/segmented";
import { createClient } from "@/lib/supabase/server";

const payload = z.object({
  nodes: z.array(z.object({ id: z.uuid(), name: z.string().nullable(), manager_id: z.uuid().nullable() })).max(150),
  limited: z.boolean(),
});

function HierarchyNodes({
  nodes,
  unnamed,
  reportsLabel,
  nested = false,
}: {
  nodes: ReportingBranch[];
  unnamed: string;
  reportsLabel: (count: number) => string;
  nested?: boolean;
}) {
  return (
    <ul className={nested ? "ms-4 mt-2 space-y-2 border-s-2 border-border ps-3 sm:ps-4" : "space-y-3"}>
      {nodes.map((node) => (
        <li key={node.id} className="min-w-0">
          <div className="flex min-w-0 items-center gap-3 rounded-xl border border-border bg-surface px-3 py-2 text-sm font-medium shadow-xs">
            <span aria-hidden>
              <Avatar name={node.name ?? unnamed} />
            </span>
            <bdi className="min-w-0 break-words">{node.name ?? unnamed}</bdi>
            {node.reports.length ? (
              <span className="ms-auto shrink-0 text-xs font-normal text-muted">
                {reportsLabel(node.reports.length)}
              </span>
            ) : null}
          </div>
          {node.reports.length ? (
            <HierarchyNodes nodes={node.reports} unnamed={unnamed} reportsLabel={reportsLabel} nested />
          ) : null}
        </li>
      ))}
    </ul>
  );
}

export async function generateMetadata() {
  const t = await getTranslations("workspaceReportingHierarchy");
  return { title: t("title") };
}

export default async function ReportingHierarchyPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const ctx = await requirePermission("team.read");
  if (!can(ctx, "team.manage") || (await getAccessSummary())?.aal !== "aal2") return go("/unauthorized");
  const t = await getTranslations("workspaceReportingHierarchy");
  const tv = await getTranslations("workspaceHierarchyView");
  const chart = first((await searchParams).view) === "chart";
  const result = await (await createClient()).rpc("workspace_reporting_hierarchy", { p_org: ctx.organization.id });
  const graph = payload.safeParse(result.error ? null : result.data);
  return (
    <>
      <PageHeader title={t("title")} description={t("description")} />
      <Card>
        <CardHeader
          title={t("visibleMembers")}
          description={graph.success ? t("count", { count: graph.data.nodes.length }) : undefined}
        />
        <CardBody className="space-y-4">
          {!graph.success ? (
            <ErrorState title={t("loadError")} />
          ) : (
            <>
              <p className="text-sm text-muted">{t("scope")}</p>
              <SegmentedGroup label={tv("label")}>
                <SegmentLink href="/app/team/hierarchy" active={!chart}>
                  {tv("list")}
                </SegmentLink>
                <SegmentLink href="/app/team/hierarchy?view=chart" active={chart}>
                  {tv("chart")}
                </SegmentLink>
              </SegmentedGroup>
              {graph.data.limited ? <Alert>{t("limited")}</Alert> : null}
              {graph.data.nodes.length ? (
                chart ? (
                  <WorkspaceHierarchyChart
                    nodes={reportingForest(graph.data.nodes)}
                    unnamed={t("unnamed")}
                    label={tv("chart")}
                  />
                ) : (
                  <HierarchyNodes
                    nodes={reportingForest(graph.data.nodes)}
                    unnamed={t("unnamed")}
                    reportsLabel={(count) => t("directReports", { count })}
                  />
                )
              ) : (
                <EmptyState title={t("empty")} />
              )}
            </>
          )}
        </CardBody>
      </Card>
    </>
  );
}
