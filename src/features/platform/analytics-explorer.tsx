"use client";

import { AreaChart as LineIcon, BarChart3 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useId, useState, type ReactNode } from "react";
import { AreaChartView, BarChartView } from "@/components/charts";
import { useFormatLocale } from "@/components/format-locale";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { cn, formatCurrency, formatNumber } from "@/lib/utils";
import { sparklinePoints } from "./list-kpi-chart";

export type ExplorerMetric = {
  key: string;
  label: string;
  explanation: string;
  /** Chart colour, kept wherever this figure appears. */
  color: number;
  money?: boolean;
  icon: ReactNode;
};

/**
 * One question at a time: choose a figure and the chart below answers it, with the answer in words above it.
 * The last month is still running, so it is named as such and left out of the month-on-month sentence.
 */
export function AnalyticsExplorer({
  metrics,
  rows,
  currency,
  currentMonth,
}: {
  metrics: ExplorerMetric[];
  rows: ({ month: string; key: string } & Record<string, string | number>)[];
  currency: string;
  /** The key of the month that has not finished. */
  currentMonth: string;
}) {
  const t = useTranslations("analyticsExplorer");
  const locale = useFormatLocale();
  const id = useId();
  const [chosen, setChosen] = useState(metrics[0]!.key);
  const [bars, setBars] = useState(false);
  const metric = metrics.find((item) => item.key === chosen) ?? metrics[0]!;
  const format = (item: ExplorerMetric, value: number) =>
    item.money ? formatCurrency(value, currency, locale) : formatNumber(value, locale);
  const valuesOf = (item: ExplorerMetric) => rows.map((row) => Number(row[item.key]) || 0);
  const totalOf = (item: ExplorerMetric) => valuesOf(item).reduce((sum, value) => sum + value, 0);

  const values = valuesOf(metric);
  const bestIndex = values.reduce((best, value, i) => (value > values[best]! ? i : best), 0);
  const finished = rows.filter((row) => row.key !== currentMonth);
  const [before, last] = finished.slice(-2);
  const change = before && last ? Number(last[metric.key]) - Number(before[metric.key]) : null;
  const sentence =
    totalOf(metric) === 0
      ? t("nothing")
      : t("best", { month: rows[bestIndex]!.month, value: format(metric, values[bestIndex]!) });
  const comparison =
    change === null || !before || !last
      ? null
      : t(change > 0 ? "up" : change < 0 ? "down" : "same", {
          last: last.month,
          before: before.month,
          value: format(metric, Math.abs(change)),
        });

  return (
    <section aria-label={t("title")} className="grid min-w-0 gap-4">
      <p className="text-sm text-muted">{t("choose")}</p>
      <div role="group" aria-label={t("title")} className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        {metrics.map((item) => {
          const active = item.key === metric.key;
          return (
            <button
              key={item.key}
              type="button"
              aria-pressed={active}
              aria-controls={id}
              onClick={() => setChosen(item.key)}
              data-kpi={item.color + 1}
              data-explorable=""
              className={cn(
                "stat-card @container relative cursor-pointer rounded-xl border bg-surface p-4 text-start shadow-xs",
                active && "kpi-active",
              )}
            >
              <span className="flex items-center gap-2 text-13 font-medium text-muted">
                <span
                  aria-hidden
                  className="kpi-chip grid size-7 shrink-0 place-items-center rounded-lg text-subtle [&_svg]:size-4"
                >
                  {item.icon}
                </span>
                {item.label}
              </span>
              <span className="mt-2 block text-[clamp(1.125rem,10cqi,1.75rem)] leading-tight font-semibold tracking-tight whitespace-nowrap tabular-nums">
                {format(item, totalOf(item))}
              </span>
              <svg className="kpi-spark" viewBox="0 0 160 32" preserveAspectRatio="none" aria-hidden>
                <polygon points={"0,32 " + sparklinePoints(valuesOf(item)) + " 160,32"} />
                <polyline points={sparklinePoints(valuesOf(item))} vectorEffect="non-scaling-stroke" />
              </svg>
            </button>
          );
        })}
      </div>
      <Card id={id} className="min-w-0 p-4 sm:p-5">
        <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 flex-1 basis-64" aria-live="polite">
            <h2 className="text-base font-semibold">{metric.label}</h2>
            <p className="mt-1 text-sm text-foreground">
              {sentence} {comparison}
            </p>
            <p className="mt-1 text-13 text-muted">{metric.explanation}</p>
          </div>
          <div role="group" aria-label={t("chartType")} className="flex gap-1 rounded-lg bg-surface-muted p-1">
            {[
              { value: false, label: t("line"), icon: <LineIcon aria-hidden /> },
              { value: true, label: t("bars"), icon: <BarChart3 aria-hidden /> },
            ].map((option) => (
              <Button
                key={option.label}
                size="xs"
                variant="ghost"
                aria-pressed={bars === option.value}
                onClick={() => setBars(option.value)}
                className={cn(bars === option.value && "bg-surface text-foreground shadow-xs")}
              >
                {option.icon}
                {option.label}
              </Button>
            ))}
          </div>
        </div>
        {bars ? (
          <BarChartView
            key={"b" + metric.key}
            data={rows}
            xKey="month"
            bars={[{ key: metric.key, label: metric.label }]}
            currency={metric.money ? currency : undefined}
            wholeNumbers={!metric.money}
            height={300}
            color={metric.color}
          />
        ) : (
          <AreaChartView
            key={"a" + metric.key}
            data={rows}
            xKey="month"
            areas={[{ key: metric.key, label: metric.label }]}
            currency={metric.money ? currency : undefined}
            wholeNumbers={!metric.money}
            height={300}
            color={metric.color}
          />
        )}
      </Card>
    </section>
  );
}
