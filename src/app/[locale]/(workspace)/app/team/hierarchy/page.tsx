import { Network } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { z } from "zod";
import { buttonClass } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Alert, EmptyState, ErrorState } from "@/components/ui/feedback";
import { reportingForest, type ReportingBranch } from "@/features/team/workspace-reporting-hierarchy";
import { WorkspaceHierarchyChart } from "@/features/team/workspace-hierarchy-chart";
import { first, type SearchParams } from "@/lib/list-params";
import { Link } from "@/i18n/navigation";
import { go } from "@/lib/auth/redirect";
import { getAccessSummary } from "@/lib/auth/session";
import { requirePermission } from "@/lib/auth/workspace";
import { can } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { WorkspaceAdminHeader } from "../../workspace-admin-header";

const payload = z.object({
  nodes: z.array(z.object({ id: z.uuid(), name: z.string().nullable(), manager_id: z.uuid().nullable() })).max(150),
  limited: z.boolean(),
});

function HierarchyNodes({
  nodes,
  unnamed,
  nested = false,
}: {
  nodes: ReportingBranch[];
  unnamed: string;
  nested?: boolean;
}) {
  return (
    <ul className={nested ? "mt-2 space-y-2 border-s border-border ps-2 sm:ps-3" : "space-y-4"}>
      {nodes.map((node) => (
        <li key={node.id} className="min-w-0">
          <div className="rounded-md border border-border bg-surface px-2.5 py-1.5 text-sm font-medium break-words">
            <bdi>{node.name ?? unnamed}</bdi>
          </div>
          {node.reports.length ? <HierarchyNodes nodes={node.reports} unnamed={unnamed} nested /> : null}
        </li>
      ))}
    </ul>
  );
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
      <WorkspaceAdminHeader
        icon={<Network />}
        title={t("title")}
        description={t("description")}
        actions={
          <Link href="/app/team" className={buttonClass("outline", "sm")}>
            {t("back")}
          </Link>
        }
      />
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
              <div className="flex flex-wrap gap-2" role="group" aria-label={tv("label")}>
                <Link
                  href="/app/team/hierarchy"
                  aria-current={!chart ? "page" : undefined}
                  className={buttonClass(chart ? "outline" : "secondary", "sm")}
                >
                  {tv("list")}
                </Link>
                <Link
                  href="/app/team/hierarchy?view=chart"
                  aria-current={chart ? "page" : undefined}
                  className={buttonClass(chart ? "secondary" : "outline", "sm")}
                >
                  {tv("chart")}
                </Link>
              </div>
              {graph.data.limited ? <Alert>{t("limited")}</Alert> : null}
              {graph.data.nodes.length ? (
                chart ? (
                  <WorkspaceHierarchyChart
                    nodes={reportingForest(graph.data.nodes)}
                    unnamed={t("unnamed")}
                    label={tv("chart")}
                  />
                ) : (
                  <HierarchyNodes nodes={reportingForest(graph.data.nodes)} unnamed={t("unnamed")} />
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
