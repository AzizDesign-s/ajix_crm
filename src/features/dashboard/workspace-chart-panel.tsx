"use client";

import { useTranslations } from "next-intl";
import type { ReactNode } from "react";
import { useFormatLocale } from "@/components/format-locale";
import { AreaChartView, BarChartView, DonutChartView } from "@/components/charts/charts";
import { ChartCard } from "@/components/ui/card";
import { formatCurrency, formatNumber } from "@/lib/utils";
import type { PanelChart } from "./workspace-widget-layout";

export type ChartPanelData = {
  rows: { name: string; value: number }[];
  valueLabel: string;
  description?: string;
  currency?: string;
  actions?: ReactNode;
  /** How each row divides into parts that add up to its total. */
  stack?: { series: { key: string; label: string }[]; rows: Record<string, string | number>[] };
};
const DONUT_SLICES = 6;

/** A dashboard panel drawn with the reader's own title, chart type and legend choice. */
export function WorkspaceChartPanel({
  title,
  chart,
  legend = true,
  data,
  footer,
}: {
  title: string;
  chart: PanelChart;
  legend?: boolean;
  data: ChartPanelData;
  footer?: ReactNode;
}) {
  const t = useTranslations("dashboardPanels");
  const locale = useFormatLocale();
  const { rows, currency, valueLabel } = data;
  const format = (value: number) => (currency ? formatCurrency(value, currency, locale) : formatNumber(value, locale));
  const stack = chart === "stacked" ? data.stack : undefined;
  // Each part of a stacked panel is shown as its own table row, with how many converted.
  const tableRows: { name: string; value: number; converted?: number }[] = data.stack
    ? data.stack.rows.map((row) => ({
        name: String(row.name),
        value: Number(row.converted) + Number(row.open),
        converted: Number(row.converted),
      }))
    : rows;
  const filled = rows.some((row) => row.value > 0);
  const top = Math.max(...rows.map((row) => row.value), 0);
  const ranked = [...rows].sort((a, b) => b.value - a.value);
  const slices =
    rows.length > DONUT_SLICES
      ? [
          ...ranked.slice(0, DONUT_SLICES - 1),
          {
            name: t("other"),
            value: ranked.slice(DONUT_SLICES - 1).reduce((sum, row) => sum + row.value, 0),
          },
        ]
      : rows;
  return (
    <ChartCard
      className="min-w-0"
      title={title}
      description={data.description}
      actions={data.actions}
      summary={
        chart === "table"
          ? undefined
          : stack
            ? stack.rows
                .map(
                  (row) =>
                    `${row.name}: ${stack.series.map(({ key, label }) => `${label} ${format(Number(row[key]))}`).join(", ")}`,
                )
                .join("; ")
            : rows.map((row) => `${row.name}: ${format(row.value)}`).join("; ")
      }
    >
      {!filled ? (
        <p className="py-8 text-center text-sm text-muted">{t("empty")}</p>
      ) : chart === "donut" ? (
        <DonutChartView data={slices} nameKey="name" valueKey="value" currency={currency} legend={legend} />
      ) : chart === "line" ? (
        <AreaChartView
          data={rows}
          xKey="name"
          areas={[{ key: "value", label: valueLabel }]}
          currency={currency}
          legend={legend}
          height={240}
        />
      ) : stack ? (
        <BarChartView
          data={stack.rows}
          xKey="name"
          bars={stack.series}
          currency={currency}
          legend={legend}
          stacked
          horizontal
          wholeNumbers={!currency}
          height={Math.max(200, stack.rows.length * 34 + 90)}
        />
      ) : chart === "bar" || chart === "stacked" ? (
        <BarChartView
          data={rows}
          xKey="name"
          bars={[{ key: "value", label: valueLabel }]}
          currency={currency}
          legend={legend}
          horizontal
          height={Math.max(220, rows.length * 34 + 60)}
        />
      ) : chart === "funnel" ? (
        <ol className="space-y-1.5" aria-label={title}>
          {rows.map((row) => (
            <li key={row.name} className="text-xs">
              <span className="flex justify-between gap-3">
                <bdi className="min-w-0 truncate">{row.name}</bdi>
                <span className="tabular text-muted">{format(row.value)}</span>
              </span>
              <span
                aria-hidden
                className="mx-auto mt-1 block h-5 min-w-1 rounded-sm bg-primary"
                style={{ width: `${top ? (row.value / top) * 100 : 0}%` }}
              />
            </li>
          ))}
        </ol>
      ) : (
        <div className="max-h-80 overflow-auto" tabIndex={0} role="region" aria-label={title}>
          <table className="w-full text-sm">
            <thead className="text-xs text-muted">
              <tr>
                <th scope="col" className="py-2 text-start font-medium">
                  {t("name")}
                </th>
                <th scope="col" className="py-2 text-end font-medium">
                  {valueLabel}
                </th>
                {data.stack ? (
                  <>
                    <th scope="col" className="py-2 text-end font-medium">
                      {t("converted")}
                    </th>
                    <th scope="col" className="py-2 text-end font-medium">
                      {t("rate")}
                    </th>
                  </>
                ) : null}
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {tableRows.map((row, index) => (
                <tr key={index + row.name}>
                  <td className="py-2">{row.name}</td>
                  <td className="tabular py-2 text-end">{format(row.value)}</td>
                  {row.converted !== undefined ? (
                    <>
                      <td className="tabular py-2 text-end">{format(row.converted)}</td>
                      <td className="tabular py-2 text-end text-muted">
                        {row.value ? formatNumber(Math.round((row.converted / row.value) * 100), locale) + "%" : "—"}
                      </td>
                    </>
                  ) : null}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {footer}
    </ChartCard>
  );
}
