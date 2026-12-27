"use client";

import { useFormatLocale } from "@/components/format-locale";
import { useLocale } from "next-intl";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { formatCompactCurrency, formatNumber } from "@/lib/utils";

const COLORS = [
  "var(--chart-1)",
  "var(--chart-2)",
  "var(--chart-3)",
  "var(--chart-4)",
  "var(--chart-5)",
  "var(--chart-6)",
];
const TONE_TO_COLOR: Record<string, string> = {
  blue: "var(--chart-3)",
  violet: "var(--chart-2)",
  indigo: "var(--chart-1)",
  amber: "var(--chart-5)",
  green: "var(--chart-4)",
  red: "var(--chart-6)",
  slate: "var(--chart-neutral)",
};

const tooltipStyle = {
  contentStyle: {
    background: "var(--surface-elevated)",
    border: "1px solid var(--border)",
    borderRadius: 8,
    fontSize: 12,
    color: "var(--foreground)",
    boxShadow: "var(--shadow-md)",
  },
  cursor: { fill: "var(--surface-muted)" },
};

type Datum = Record<string, string | number | null>;

/** Names stay in the text colour; the mark beside them carries the series colour. */
const legendText = (name: string) => <span className="text-muted">{name}</span>;

export function BarChartView({
  data,
  xKey,
  bars,
  currency,
  height = 260,
  wholeNumbers = false,
  subtleHover = false,
  horizontal = false,
  colorKey,
  legend,
  stacked = false,
}: {
  data: Datum[];
  xKey: string;
  bars: { key: string; label: string }[];
  currency?: string;
  height?: number;
  wholeNumbers?: boolean;
  subtleHover?: boolean;
  horizontal?: boolean;
  colorKey?: string;
  /** Puts the series of one row end to end, so the bar shows their total. */
  stacked?: boolean;
  /** Shown for several series unless set. */
  legend?: boolean;
}) {
  const locale = useLocale();
  const formatLocale = useFormatLocale();
  const fmt = (v: number) =>
    currency ? formatCompactCurrency(v, currency, formatLocale) : formatNumber(v, formatLocale);
  const rtl = locale === "ar";
  return (
    <ResponsiveContainer width="100%" height={height}>
      <BarChart
        data={data}
        layout={horizontal ? "vertical" : "horizontal"}
        margin={{ top: 8, right: 8, bottom: 0, left: 0 }}
      >
        <CartesianGrid
          stroke="var(--chart-grid)"
          strokeDasharray="3 3"
          vertical={horizontal}
          horizontal={!horizontal}
        />
        {horizontal ? (
          <>
            <XAxis
              type="number"
              tickFormatter={fmt}
              allowDecimals={!wholeNumbers}
              tick={{ fontSize: 11, fill: "var(--muted)" }}
              axisLine={false}
              tickLine={false}
              reversed={rtl}
            />
            <YAxis
              type="category"
              dataKey={xKey}
              width={120}
              tick={{ fontSize: 11, fill: "var(--muted)" }}
              axisLine={false}
              tickLine={false}
              orientation={rtl ? "right" : "left"}
            />
          </>
        ) : (
          <>
            <XAxis
              dataKey={xKey}
              tick={{ fontSize: 11, fill: "var(--muted)" }}
              axisLine={false}
              tickLine={false}
              interval={0}
              reversed={rtl}
            />
            <YAxis
              tickFormatter={fmt}
              allowDecimals={!wholeNumbers}
              tick={{ fontSize: 11, fill: "var(--muted)" }}
              axisLine={false}
              tickLine={false}
              width={currency ? 84 : 56}
              orientation={rtl ? "right" : "left"}
            />
          </>
        )}
        <Tooltip
          {...tooltipStyle}
          cursor={subtleHover ? false : tooltipStyle.cursor}
          shared={subtleHover ? false : undefined}
          animationDuration={subtleHover ? 150 : undefined}
          content={
            subtleHover
              ? ({ active, payload, label }) => {
                  const entries = (payload ?? []).filter(
                    (item) => typeof item.value === "number" && Number.isFinite(item.value),
                  );
                  if (!active || !entries.length) return null;
                  const point = entries[0]?.payload?.[xKey];
                  return (
                    <div className="chart-point-tooltip min-w-28 rounded-xl border border-border bg-surface-elevated px-3 py-2 text-xs text-foreground shadow-md">
                      <p className="mb-1 font-semibold">{String(label ?? point ?? "")}</p>
                      {entries.map((item) => (
                        <div
                          key={String(item.dataKey ?? item.name)}
                          className="flex items-center justify-between gap-3"
                        >
                          <span className="text-muted">{item.name}</span>
                          <b className="tabular">{fmt(Number(item.value))}</b>
                        </div>
                      ))}
                    </div>
                  );
                }
              : undefined
          }
          formatter={(v) => fmt(Number(v))}
        />
        {(legend ?? bars.length > 1) ? <Legend wrapperStyle={{ fontSize: 12 }} formatter={legendText} /> : null}
        {bars.map((b, i) => (
          <Bar
            key={b.key}
            dataKey={b.key}
            name={b.label}
            fill={COLORS[i % COLORS.length]}
            stackId={stacked ? "total" : undefined}
            stroke={stacked ? "var(--surface)" : undefined}
            radius={stacked ? 0 : horizontal ? [0, 4, 4, 0] : [4, 4, 0, 0]}
            maxBarSize={36}
          >
            {colorKey
              ? data.map((d, j) => (
                  <Cell key={j} fill={TONE_TO_COLOR[String(d[colorKey])] ?? COLORS[j % COLORS.length]} />
                ))
              : null}
          </Bar>
        ))}
      </BarChart>
    </ResponsiveContainer>
  );
}

export function AreaChartView({
  data,
  xKey,
  areas,
  currency,
  height = 260,
  wholeNumbers = false,
  subtleHover = false,
  legend,
}: {
  data: Datum[];
  xKey: string;
  areas: { key: string; label: string }[];
  currency?: string;
  height?: number;
  wholeNumbers?: boolean;
  subtleHover?: boolean;
  legend?: boolean;
}) {
  const locale = useLocale();
  const formatLocale = useFormatLocale();
  const fmt = (v: number) =>
    currency ? formatCompactCurrency(v, currency, formatLocale) : formatNumber(v, formatLocale);
  return (
    <ResponsiveContainer width="100%" height={height}>
      <AreaChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
        <defs>
          {areas.map((a, i) => (
            <linearGradient key={a.key} id={`grad-${a.key}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={COLORS[i]} stopOpacity={0.35} />
              <stop offset="100%" stopColor={COLORS[i]} stopOpacity={0} />
            </linearGradient>
          ))}
        </defs>
        <CartesianGrid stroke="var(--chart-grid)" strokeDasharray="3 3" vertical={false} />
        <XAxis
          dataKey={xKey}
          tick={{ fontSize: 11, fill: "var(--muted)" }}
          axisLine={false}
          tickLine={false}
          reversed={locale === "ar"}
        />
        <YAxis
          tickFormatter={fmt}
          allowDecimals={!wholeNumbers}
          tick={{ fontSize: 11, fill: "var(--muted)" }}
          axisLine={false}
          tickLine={false}
          width={currency ? 84 : 56}
          orientation={locale === "ar" ? "right" : "left"}
        />
        <Tooltip
          {...tooltipStyle}
          cursor={subtleHover ? false : tooltipStyle.cursor}
          animationDuration={subtleHover ? 150 : undefined}
          content={
            subtleHover
              ? ({ active, payload, label }) => {
                  const entries = (payload ?? []).filter(
                    (item) => typeof item.value === "number" && Number.isFinite(item.value),
                  );
                  if (!active || !entries.length) return null;
                  const point = entries[0]?.payload?.[xKey];
                  return (
                    <div className="chart-point-tooltip min-w-28 rounded-xl border border-border bg-surface-elevated px-3 py-2 text-xs text-foreground shadow-md">
                      <p className="mb-1 font-semibold">{String(label ?? point ?? "")}</p>
                      {entries.map((item) => (
                        <div
                          key={String(item.dataKey ?? item.name)}
                          className="flex items-center justify-between gap-3"
                        >
                          <span className="text-muted">{item.name}</span>
                          <b className="tabular">{fmt(Number(item.value))}</b>
                        </div>
                      ))}
                    </div>
                  );
                }
              : undefined
          }
          formatter={(v) => fmt(Number(v))}
        />
        {(legend ?? areas.length > 1) ? <Legend wrapperStyle={{ fontSize: 12 }} formatter={legendText} /> : null}
        {areas.map((a, i) => (
          <Area
            key={a.key}
            type="monotone"
            dataKey={a.key}
            name={a.label}
            stroke={COLORS[i]}
            strokeWidth={2}
            fill={`url(#grad-${a.key})`}
          />
        ))}
      </AreaChart>
    </ResponsiveContainer>
  );
}

export function DonutChartView({
  data,
  nameKey,
  valueKey,
  height = 240,
  currency,
  legend = true,
}: {
  data: Datum[];
  nameKey: string;
  valueKey: string;
  height?: number;
  currency?: string;
  legend?: boolean;
}) {
  const formatLocale = useFormatLocale();
  return (
    <ResponsiveContainer width="100%" height={height}>
      <PieChart>
        <Pie
          data={data}
          dataKey={valueKey}
          nameKey={nameKey}
          innerRadius="58%"
          outerRadius="85%"
          paddingAngle={2}
          stroke="var(--surface)"
        >
          {data.map((_, i) => (
            <Cell key={i} fill={COLORS[i % COLORS.length]} />
          ))}
        </Pie>
        <Tooltip
          {...tooltipStyle}
          formatter={(v) =>
            currency ? formatCompactCurrency(Number(v), currency, formatLocale) : formatNumber(Number(v), formatLocale)
          }
        />
        {legend ? <Legend wrapperStyle={{ fontSize: 12 }} formatter={legendText} iconType="circle" /> : null}
      </PieChart>
    </ResponsiveContainer>
  );
}
