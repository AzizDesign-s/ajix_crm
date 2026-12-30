import { PageHeader } from "@/components/ui/page-header";
import { getTranslations } from "next-intl/server";
import { FormField } from "@/components/ui/form-field";
import { Card, CardBody } from "@/components/ui/card";
import { Button, buttonClass } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { Link } from "@/i18n/navigation";
import { getWorkspace } from "@/lib/auth/workspace";
import { go } from "@/lib/auth/redirect";
import { can, scopeOf } from "@/lib/permissions";
import { readTeamSalesTargets, TeamSalesTargetPanel } from "@/features/reports/team-sales-target-panel";
import { WorkspaceUnitWorkload, readUnitWorkload } from "@/features/team/workspace-unit-workload";
import {
  teamInsightsAccess,
  permittedInsightUnits,
  teamInsightSelection,
} from "@/features/team/workspace-team-insights-model";
import type { SearchParams } from "@/lib/list-params";

export async function generateMetadata() {
  const t = await getTranslations("workspaceTeamInsights");
  return { title: t("title") };
}

export default async function WorkspaceTeamInsights({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<SearchParams>;
}) {
  const ctx = await getWorkspace();
  if (!teamInsightsAccess(ctx)) return go("/unauthorized");
  const { locale } = await params,
    sp = await searchParams,
    t = await getTranslations("workspaceTeamInsights"),
    unitCopy = await getTranslations("workspaceUnitWorkload");
  const reports = can(ctx, "reports.read") && can(ctx, "deals.read");
  const [workload, team, department] = await Promise.all([
    readUnitWorkload(ctx),
    reports ? readTeamSalesTargets(ctx.organization.id, "team") : null,
    reports && scopeOf(ctx, "team.read") === "all" ? readTeamSalesTargets(ctx.organization.id, "department") : null,
  ]);
  const options = permittedInsightUnits(ctx, [
    ...(workload?.rows ?? []),
    ...(team?.status === "ok"
      ? team.data.rows.map((row) => ({ id: row.id, name: row.name, kind: "team" as const }))
      : []),
    ...(department?.status === "ok"
      ? department.data.rows.map((row) => ({ id: row.id, name: row.name, kind: "department" as const }))
      : []),
  ]);
  const selected = teamInsightSelection(sp.unit, options);
  const scopeLimited = scopeOf(ctx, "team.read") === "team";
  const selection =
    selected.status === "selected"
      ? selected.unit
      : scopeLimited && ctx.membership.team_id
        ? { kind: "team" as const, id: ctx.membership.team_id }
        : undefined;
  const selectedValue = selected.status === "selected" ? selected.unit.kind + ":" + selected.unit.id : "";
  return (
    <>
      <PageHeader
        title={t("title")}
        description={t("description")}
        actions={
          reports ? (
            <Link href="/app/reports" className={buttonClass("outline", "sm")}>
              {t("reports")}
            </Link>
          ) : undefined
        }
      />
      <div className="space-y-4">
        <Card>
          <CardBody className="space-y-2">
            <form method="get" aria-label={t("filter")} className="flex flex-wrap items-end gap-3">
              <FormField label={t("unit")} className="min-w-48 flex-1 sm:max-w-md">
                <Select
                  name="unit"
                  defaultValue={selectedValue}
                  placeholder={t("all")}
                  options={options.map((o) => ({
                    value: o.kind + ":" + o.id,
                    label: unitCopy(o.kind === "team" ? "teamGroup" : "department") + ": " + o.name,
                  }))}
                />
              </FormField>
              <Button type="submit">{t("apply")}</Button>
            </form>
            {selected.status === "invalid" ? (
              <p role="status" className="text-sm text-danger">
                {t("unavailable")}
              </p>
            ) : null}
          </CardBody>
        </Card>
        {selected.status !== "invalid" ? (
          <>
            <WorkspaceUnitWorkload
              ctx={ctx}
              locale={locale}
              preloaded={workload}
              selection={selection}
              compact={false}
            />
            {team && (!selection || selection.kind === "team") ? (
              <TeamSalesTargetPanel
                org={ctx.organization.id}
                locale={locale}
                preloaded={team}
                filterId={selection?.id}
                readOnly
              />
            ) : null}
            {department && (!selection || selection.kind === "department") ? (
              <TeamSalesTargetPanel
                org={ctx.organization.id}
                locale={locale}
                kind="department"
                preloaded={department}
                filterId={selection?.id}
                readOnly
              />
            ) : null}
            {options.length === 0 ? (
              <Card>
                <CardBody>
                  <p role="status" className="text-sm text-muted">
                    {t("empty")}
                  </p>
                </CardBody>
              </Card>
            ) : null}
          </>
        ) : null}
      </div>
    </>
  );
}
