import { WorkspaceBuilderSchedulePanel } from "@/features/reports/workspace-builder-schedule-panel";
import { WorkspaceBuilderRunHistory } from "@/features/reports/workspace-builder-runs-panel";
import { BuilderDefinitionsControls } from "@/features/reports/workspace-builder-definitions-controls";
import {
  builderDefinitionCopy,
  builderDefinitionId,
  builderDefinitions,
} from "@/features/reports/workspace-builder-definitions-model";
import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { Button } from "@/components/ui/button";
import { ReportNav } from "@/features/reports/report-nav";
import { FormField } from "@/components/ui/form-field";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { BarChartView } from "@/components/charts";
import { EmptyState, ErrorState } from "@/components/ui/feedback";
import { DateInput } from "@/components/ui/input";
import { PageHeader } from "@/components/ui/page-header";
import {
  builderCopy,
  builderChartRows,
  BUILDER_CHART_LIMIT,
  builderMetricCaption,
  canShowQuotationApprovalBuilder,
  canShowDirectoryBuilder,
  canShowGroupedBuilder,
  groupedDatasets,
  productStatus,
  directoryStatus,
  quotationApprovalStatus,
  builderPath,
  customReportDefinition,
  datasets,
  parseCustomReportRows,
  suggestedBuilderDates,
  type Dataset,
} from "@/features/reports/workspace-custom-report-builder-model";
import { requirePermission } from "@/lib/auth/workspace";
import type { SearchParams } from "@/lib/list-params";
import { can } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { formatNumber } from "@/lib/utils";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  return { title: builderCopy((await params).locale).title };
}
export default async function CustomReportBuilder({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<SearchParams>;
}) {
  const ctx = await requirePermission("reports.read");
  const { locale } = await params;
  const c = builderCopy(locale);
  const tx = await getTranslations("reportExtras");
  const activityLabels = await getTranslations("activities.types");
  const label = (original: string) => {
    if (dataset === "deals" && (original === "open" || original === "won" || original === "lost"))
      return c.dealStatuses[original];
    if (dataset === "quotation_approvals") {
      const status = quotationApprovalStatus.safeParse(original);
      if (status.success) return c.quotationApprovalStatuses[status.data];
    }
    if (dataset === "contacts_directory" || dataset === "companies_directory") {
      const state = directoryStatus.safeParse(original);
      if (state.success) return c.directoryStatuses[state.data];
    }
    if (dataset === "products_status") {
      const state = productStatus.safeParse(original);
      if (state.success) return c.productStatuses[state.data];
    }
    return dataset === "activities" && activityLabels.has(original as "task")
      ? activityLabels(original as "task")
      : original;
  };
  const query = await searchParams;
  const available: Dataset[] = [
    ...(can(ctx, "leads.read") ? (["leads"] as const) : []),
    ...(can(ctx, "activities.read") ? (["activities"] as const) : []),
    ...(can(ctx, "deals.read") ? (["deals"] as const) : []),
    ...(canShowQuotationApprovalBuilder(ctx) ? (["quotation_approvals"] as const) : []),
    ...(canShowDirectoryBuilder(ctx, "contacts") ? (["contacts_directory"] as const) : []),
    ...(canShowDirectoryBuilder(ctx, "companies") ? (["companies_directory"] as const) : []),
    ...groupedDatasets.filter((key) => canShowGroupedBuilder(ctx, key)),
  ];
  if (!available.length) notFound();
  const db = await createClient();
  const loaded = await db.rpc("workspace_builder_definitions", { p_org: ctx.organization.id });
  const definitionsParsed = builderDefinitions.safeParse(loaded.data);
  const definitions = !loaded.error && definitionsParsed.success ? definitionsParsed.data : null;
  const hasSaved = query.saved !== undefined;
  const id = builderDefinitionId.safeParse(query.saved);
  const saved = id.success ? definitions?.find((x) => x.id === id.data) : undefined;
  const availableSaved = saved && available.includes(saved.dataset) ? saved : undefined;
  const requested = query.dataset ?? available[0];
  const definition = availableSaved
    ? customReportDefinition({
        dataset: availableSaved.dataset,
        metric: availableSaved.metrics,
        from: availableSaved.start_date,
        to: availableSaved.end_date,
      })
    : hasSaved
      ? customReportDefinition({ dataset: available[0] })
      : customReportDefinition({ ...query, dataset: requested });
  const dataset = definition.dataset;
  if (!available.includes(dataset)) notFound();
  const outcome = definition.run
    ? await db.rpc("preview_workspace_custom_report", {
        p_org: ctx.organization.id,
        p_dataset: dataset,
        p_metrics: definition.run.metrics,
        p_start: definition.run.start,
        p_end: definition.run.end,
      })
    : null;
  const result =
    outcome && !outcome.error && definition.run
      ? parseCustomReportRows(outcome.data, definition.run.metrics, dataset)
      : null;
  const selected = definition.run?.metrics;
  const suggested = suggestedBuilderDates();
  return (
    <>
      <PageHeader title={c.title} description={c.description} />
      {hasSaved && !availableSaved ? <ErrorState title={builderDefinitionCopy(locale).missing} /> : null}
      <div className="grid min-w-0 gap-4 xl:grid-cols-[minmax(0,15rem)_minmax(0,1fr)]">
        <ReportNav
          label={c.title}
          choose={tx("choose", { report: c.datasets[dataset] })}
          current={dataset}
          groups={[
            {
              key: "datasets",
              items: available.map((key) => ({ key, label: c.datasets[key], href: builderPath + "?dataset=" + key })),
            },
          ]}
        />
        <div className="min-w-0 space-y-4">
          <Card>
            <CardHeader
              title={c.datasets[dataset]}
              description={
                dataset === "activities"
                  ? c.hint
                  : dataset === "deals"
                    ? c.dealsHint
                    : dataset === "quotation_approvals"
                      ? c.quotationApprovalHint
                      : dataset === "contacts_directory" || dataset === "companies_directory"
                        ? c.directoryHint
                        : groupedDatasets.some((key) => key === dataset)
                          ? c.groupedHint
                          : undefined
              }
            />
            <CardBody>
              <form method="get" className="space-y-4">
                <input type="hidden" name="dataset" value={dataset} />
                <fieldset className="space-y-2">
                  <legend className="text-sm font-medium">{c.dates}</legend>
                  <div className="flex flex-wrap gap-3">
                    <FormField label={c.from}>
                      <DateInput name="from" required defaultValue={definition.run?.start ?? suggested.start} />
                    </FormField>
                    <FormField label={c.to}>
                      <DateInput name="to" required defaultValue={definition.run?.end ?? suggested.end} />
                    </FormField>
                  </div>
                </fieldset>
                <fieldset className="flex flex-wrap gap-3">
                  <legend className="mb-1 text-sm font-medium">{c.measures}</legend>
                  {datasets[dataset].map((metric, index) => (
                    <label
                      key={metric}
                      className="inline-flex min-h-9 cursor-pointer items-center gap-2 rounded-lg border border-border px-3 text-sm transition-colors hover:border-border-strong has-checked:border-action has-checked:bg-primary-soft"
                    >
                      <input
                        type="checkbox"
                        className="size-4 accent-(--action)"
                        name="metric"
                        value={metric}
                        defaultChecked={selected?.includes(metric) ?? index === 0}
                      />
                      {builderMetricCaption(c, dataset, metric)}
                    </label>
                  ))}
                </fieldset>
                <Button type="submit">{c.run}</Button>
              </form>
            </CardBody>
          </Card>
          {definition.attempted && !definition.run ? <ErrorState title={c.invalid} /> : null}
          {outcome && !result ? <ErrorState title={outcome.error?.code === "42501" ? c.noAccess : c.failed} /> : null}
          {result && definition.run ? (
            <Card>
              <CardHeader
                title={c.results}
                description={
                  <bdi>
                    {definition.run.start} · {definition.run.end} UTC
                  </bdi>
                }
              />
              <CardBody>
                {result.truncated ? <p className="mb-3 text-sm text-muted">{c.limit}</p> : null}
                {!result.rows.length ? (
                  <EmptyState title={c.empty} />
                ) : (
                  <div className="min-w-0 space-y-4">
                    <figure className="min-w-0">
                      <figcaption className="mb-2 text-sm font-medium">{c.chartTitle}</figcaption>
                      {result.rows.length > BUILDER_CHART_LIMIT ? (
                        <p className="mb-2 text-xs text-muted">{c.chartLimit}</p>
                      ) : null}
                      <BarChartView
                        data={builderChartRows(result.rows, definition.run.metrics, label)}
                        xKey="group"
                        bars={definition.run.metrics.map((metric) => ({
                          key: metric,
                          label: builderMetricCaption(c, dataset, metric),
                        }))}
                        horizontal
                        wholeNumbers
                        height={Math.max(
                          180,
                          Math.min(BUILDER_CHART_LIMIT, result.rows.length) *
                            (24 + definition.run.metrics.length * 12) +
                            50,
                        )}
                      />
                    </figure>
                    <div className="overflow-x-auto" role="region" aria-label={c.results} tabIndex={0}>
                      <table className="w-full min-w-max text-sm">
                        <thead>
                          <tr className="border-b border-border">
                            <th scope="col" className="px-3 py-2 text-start">
                              {c.group}
                            </th>
                            {definition.run.metrics.map((metric) => (
                              <th key={metric} scope="col" className="px-3 py-2 text-end">
                                {builderMetricCaption(c, dataset, metric)}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-border">
                          {result.rows.map((row, index) => (
                            <tr key={row.label + index}>
                              <th scope="row" className="px-3 py-2 text-start font-medium" dir="auto">
                                {label(row.label)}
                              </th>
                              {definition.run?.metrics.map((metric) => (
                                <td key={metric} className="px-3 py-2 text-end tabular-nums">
                                  {formatNumber(row.values[metric]!, locale)}
                                </td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </CardBody>
            </Card>
          ) : null}
          {availableSaved ? (
            <WorkspaceBuilderRunHistory
              organization={ctx.organization.id}
              definition={availableSaved.id}
              locale={locale}
            />
          ) : null}
          {availableSaved?.dataset === "deals" ? (
            <WorkspaceBuilderSchedulePanel
              organization={ctx.organization.id}
              definition={availableSaved.id}
              locale={locale}
            />
          ) : null}
          <BuilderDefinitionsControls
            definitions={definitions}
            selected={availableSaved?.id}
            locale={locale}
            current={result && definition.run ? { dataset, ...definition.run } : undefined}
          />
        </div>
      </div>
    </>
  );
}
