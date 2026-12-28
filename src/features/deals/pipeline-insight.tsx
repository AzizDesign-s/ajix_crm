import { Banknote, Gauge } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { Card, CardBody, CardHeader, StatCard } from "@/components/ui/card";
import { ErrorState } from "@/components/ui/feedback";
import { LinkTabs } from "@/components/ui/page-header";
import { localizedName } from "@/features/crm/lookups";
import { createClient } from "@/lib/supabase/server";
import { formatCurrency, formatNumber } from "@/lib/utils";
import { conversionRate, insightDays, pipelineInsight, type InsightDays } from "./pipeline-insight-model";

/** Value and conversion for every open deal the user may read, including deals not shown on the board. */
export async function PipelineInsight({
  org,
  pipeline,
  days,
  locale,
}: {
  org: string;
  pipeline: string;
  days: InsightDays;
  locale: string;
}) {
  const t = await getTranslations("pipelineInsight");
  const result = await (
    await createClient()
  ).rpc("workspace_pipeline_insight", { p_org: org, p_pipeline: pipeline, p_days: days });
  const data = pipelineInsight.safeParse(result.error ? null : result.data);
  const most = Math.max(1, ...(data.success ? data.data.stages.map((stage) => stage.entered) : []));
  const percent = new Intl.NumberFormat(locale, { style: "percent", maximumFractionDigits: 1 });
  const share = (part: number, entered: number) => {
    const rate = conversionRate(part, entered);
    return rate === null ? "–" : `${percent.format(rate)} (${formatNumber(part, locale)})`;
  };
  return (
    <Card className="min-w-0">
      <CardHeader title={t("title")} description={t("description")} />
      <CardBody className="space-y-4">
        {!data.success ? (
          <ErrorState title={t("unavailable")} />
        ) : (
          <>
            <p className="text-sm">{t("open", { count: data.data.open_count })}</p>
            {data.data.totals ? (
              <div className="grid grid-cols-1 gap-3 min-[420px]:grid-cols-2 xl:grid-cols-4">
                {data.data.totals.flatMap((row) => [
                  <StatCard
                    key={row.currency + "-total"}
                    color="money"
                    icon={<Banknote />}
                    label={t("total", { currency: row.currency })}
                    value={formatCurrency(row.total, row.currency, locale)}
                  />,
                  ...(row.weighted === null
                    ? []
                    : [
                        <StatCard
                          key={row.currency + "-weighted"}
                          color="progress"
                          icon={<Gauge />}
                          label={t("weighted", { currency: row.currency })}
                          value={formatCurrency(row.weighted, row.currency, locale)}
                        />,
                      ]),
                ])}
              </div>
            ) : null}
            <LinkTabs
              active={String(days)}
              tabs={insightDays.map((value) => ({
                key: String(value),
                label: t("days", { count: value }),
                href: `/app/deals/board?pipeline=${pipeline}&days=${value}`,
              }))}
            />
            <div className="relative overflow-x-auto" role="region" aria-label={t("title")} tabIndex={0}>
              <table className="w-full min-w-md text-sm">
                <caption className="sr-only">{t("conversion")}</caption>
                <thead>
                  <tr className="border-b border-border text-xs text-muted">
                    {(["stage", "entered", "advanced", "won"] as const).map((key) => (
                      <th key={key} scope="col" className="py-2 pe-3 text-start font-medium">
                        {t(key)}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {data.data.stages.map((stage) => (
                    <tr key={stage.id} className="border-b border-border">
                      <th scope="row" className="py-2 pe-3 text-start font-medium">
                        {localizedName(stage, locale)}
                      </th>
                      <td className="tabular py-2 pe-3">
                        <span className="flex items-center gap-3">
                          <span className="min-w-6">{formatNumber(stage.entered, locale)}</span>
                          <span
                            className="h-1.5 w-full max-w-40 rounded-full bg-surface-muted max-sm:hidden"
                            aria-hidden
                          >
                            <span
                              className="block h-full rounded-full bg-info"
                              style={{ width: `${(stage.entered / most) * 100}%` }}
                            />
                          </span>
                        </span>
                      </td>
                      <td className="tabular py-2 pe-3">{share(stage.advanced, stage.entered)}</td>
                      <td className="tabular py-2 pe-3">{share(stage.won, stage.entered)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="text-xs text-muted">{t("conversionNote")}</p>
          </>
        )}
      </CardBody>
    </Card>
  );
}
