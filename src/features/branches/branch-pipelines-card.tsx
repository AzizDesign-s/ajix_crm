import { getTranslations } from "next-intl/server";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { getPipelines } from "@/features/crm/lookups";
import { Link } from "@/i18n/navigation";
import { can, canWrite, type WorkspaceContext } from "@/lib/permissions";
import { readBranchPipelines } from "./branch-pipelines";
import { BranchPipelineForm } from "./branch-pipeline-form";

export async function BranchPipelinesCard({
  ctx,
  branches,
}: {
  ctx: WorkspaceContext;
  branches: { id: string; name: string; archived_at: string | null }[];
}) {
  const active = branches.filter((branch) => !branch.archived_at);
  if (!can(ctx, "deals.read") || !active.length) return null;
  const [t, pipelines, saved] = await Promise.all([
    getTranslations("branchPipelines"),
    getPipelines(ctx.organization.id),
    readBranchPipelines(ctx.organization.id),
  ]);
  const editable = canWrite(ctx, "team.manage") && canWrite(ctx, "pipelines.manage");
  return (
    <Card>
      <CardHeader title={t("title")} description={t("description")} />
      <CardBody>
        {!saved ? (
          <p role="status" className="text-sm text-muted">
            {t("unavailable")}
          </p>
        ) : (
          <ul className="divide-y divide-border">
            {active.map((branch) => {
              const pipeline = pipelines.find((p) => p.id === saved.branches[branch.id]);
              return (
                <li key={branch.id} className="flex flex-wrap items-end justify-between gap-3 py-3">
                  <div className="min-w-0">
                    <p className="font-medium break-words">{branch.name}</p>
                    {pipeline ? (
                      <Link
                        href={"/app/deals/board?pipeline=" + pipeline.id}
                        className="text-sm text-primary hover:underline"
                      >
                        {pipeline.name}
                      </Link>
                    ) : (
                      <p className="text-sm text-muted">{t("default")}</p>
                    )}
                  </div>
                  {editable ? (
                    <BranchPipelineForm
                      key={branch.id + ":" + (pipeline?.id ?? "")}
                      branch={branch.id}
                      name={branch.name}
                      current={pipeline?.id ?? ""}
                      options={pipelines.map((p) => ({ value: p.id, label: p.name }))}
                    />
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}
      </CardBody>
    </Card>
  );
}
