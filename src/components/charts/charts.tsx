"use client";

import { useFormatLocale } from "@/components/format-locale";
import { useLocale, useTranslations } from "next-intl";
import { useId, useState, type ReactNode } from "react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { cn, formatCompactCurrency, formatCurrency, formatNumber } from "@/lib/utils";

const COLORS = [
  "var(--chart-1)",
  "var(--chart-2)",
  "var(--chart-3)",
  "var(--chart-4)",
  "var(--chart-5)",
  "var(--chart-6)",
];
const colorAt = (index: number) => COLORS[index % COLORS.length]!;
const TONE_TO_COLOR: Record<string, string> = {
  blue: "var(--chart-3)",
  violet: "var(--chart-2)",
  indigo: "var(--chart-1)",
  amber: "var(--chart-5)",
  green: "var(--chart-4)",
  red: "var(--chart-6)",
  slate: "var(--chart-neutral)",
};

type Datum = Record<string, string | number | null>;
type Series = { key: string; label: string };
type TipEntry = { name?: unknown; value?: unknown; color?: string; dataKey?: unknown; payload?: unknown };

/** One floating reading for every chart: what you point at, then each figure in full. */
function ChartTip({
  active,
  payload,
  label,
  nameKey,
  format,
}: {
  active?: boolean;
  payload?: readonly TipEntry[];
  label?: unknown;
  nameKey?: string;
  format: (value: number) => string;
}) {
  const entries = (payload ?? []).filter((item) => typeof item.value === "number" && Number.isFinite(item.value));
  if (!active || !entries.length) return null;
  const point = nameKey ? (entries[0]?.payload as Datum | undefined)?.[nameKey] : undefined;
  return (
    <div className="chart-point-tooltip min-w-32 rounded-xl border border-border bg-surface-elevated px-3 py-2 text-xs text-foreground shadow-lg">
      <p className="mb-1 font-semibold">{String(label ?? point ?? "")}</p>
      {entries.map((item, index) => (
        <div key={String(item.dataKey ?? index)} className="flex items-center justify-between gap-4">
          <span className="flex items-center gap-1.5 text-muted">
            <span aria-hidden className="size-2 rounded-full" style={{ background: item.color }} />
            {String(item.name ?? "")}
          </span>
          <b className="tabular">{format(Number(item.value))}</b>
        </div>
      ))}
    </div>
  );
}

/** The key is also the control: press a series to take it out of the picture and press again to bring it back. */
function SeriesKey({
  series,
  hidden,
  onToggle,
  onPoint,
}: {
  series: { key: string; label: string; color: string }[];
  hidden: ReadonlySet<string>;
  onToggle: (key: string) => void;
  onPoint: (key: string | null) => void;
}) {
  const t = useTranslations("charts");
  return (
    <div role="group" aria-label={t("series")} className="mt-2 flex flex-wrap justify-center gap-1.5">
      {series.map(({ key, label, color }) => {
        const off = hidden.has(key);
        return (
          <button
            key={key}
            type="button"
            aria-pressed={!off}
            title={t(off ? "show" : "hide", { name: label })}
            onClick={() => onToggle(key)}
            onPointerEnter={() => onPoint(key)}
            onPointerLeave={() => onPoint(null)}
            className={cn(
              "inline-flex min-h-7 cursor-pointer items-center gap-1.5 rounded-full border border-border px-2.5 text-xs text-muted transition-colors hover:border-border-strong hover:text-foreground",
              off && "border-dashed line-through",
            )}
          >
            <span
              aria-hidden
              className="size-2.5 rounded-full"
              style={off ? { border: "2px solid " + color } : { background: color }}
            />
            {label}
          </button>
        );
      })}
    </div>
  );
}

function useSeries(series: readonly { key: string }[]) {
  const [hidden, setHidden] = useState<ReadonlySet<string>>(new Set());
  const [pointed, setPointed] = useState<string | null>(null);
  const toggle = (key: string) =>
    setHidden((current) => {
      const next = new Set(current);
      if (next.has(key)) next.delete(key);
      // The last visible series stays: an empty chart explains nothing.
      else if (series.filter((item) => !next.has(item.key)).length > 1) next.add(key);
      return next;
    });
  const faded = (key: string) => pointed !== null && pointed !== key && !hidden.has(pointed);
  return { hidden, toggle, setPointed, faded };
}

const tick = { fontSize: 12, fill: "var(--muted)" };

function ChartBox({
  height,
  children,
  legend,
  onWidth,
}: {
  height: number;
  children: ReactNode;
  legend?: ReactNode;
  onWidth?: (width: number) => void;
}) {
  return (
    <>
      <ResponsiveContainer width="100%" height={height} onResize={onWidth}>
        {children as never}
      </ResponsiveContainer>
      {legend}
    </>
  );
}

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
  color = 0,
}: {
  data: Datum[];
  xKey: string;
  bars: Series[];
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
  /** Which chart colour the first series takes, so one figure keeps its colour everywhere. */
  color?: number;
}) {
  const locale = useLocale();
  const formatLocale = useFormatLocale();
  const id = useId();
  const { hidden, toggle, setPointed, faded } = useSeries(bars);
  const [current, setCurrent] = useState<number | null>(null);
  const [width, setWidth] = useState(0);
  /** Side by side the names would run into each other, so on a narrow chart they are set at an angle. */
  const slanted =
    !horizontal &&
    width > 0 &&
    (width - 90) / Math.max(data.length, 1) < Math.max(0, ...data.map((row) => String(row[xKey] ?? "").length)) * 6.5;
  const fmt = (v: number) =>
    currency ? formatCompactCurrency(v, currency, formatLocale) : formatNumber(v, formatLocale);
  const full = (v: number) => (currency ? formatCurrency(v, currency, formatLocale) : formatNumber(v, formatLocale));
  const rtl = locale === "ar";
  return (
    <ChartBox
      height={slanted ? height + 74 : height}
      onWidth={setWidth}
      legend={
        (legend ?? bars.length > 1) ? (
          <SeriesKey
            series={bars.map((bar, i) => ({ ...bar, color: colorAt(i + color) }))}
            hidden={hidden}
            onToggle={toggle}
            onPoint={setPointed}
          />
        ) : null
      }
    >
      <BarChart
        data={data}
        layout={horizontal ? "vertical" : "horizontal"}
        margin={{ top: 8, right: 8, bottom: 0, left: 0 }}
        onMouseMove={(state) => setCurrent(state.activeTooltipIndex == null ? null : Number(state.activeTooltipIndex))}
        onMouseLeave={() => setCurrent(null)}
      >
        <defs>
          {bars.map((bar, i) => (
            <linearGradient
              key={bar.key}
              id={id + bar.key}
              x1={horizontal ? (rtl ? "0" : "1") : "0"}
              y1="0"
              x2={horizontal ? (rtl ? "1" : "0") : "0"}
              y2={horizontal ? "0" : "1"}
            >
              <stop offset="0%" stopColor={colorAt(i + color)} />
              <stop offset="100%" stopColor={colorAt(i + color)} stopOpacity={0.5} />
            </linearGradient>
          ))}
        </defs>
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
              tick={tick}
              axisLine={false}
              tickLine={false}
              reversed={rtl}
            />
            <YAxis
              type="category"
              dataKey={xKey}
              width={Math.min(200, Math.max(120, Math.round((width || 600) * 0.34)))}
              tick={tick}
              axisLine={false}
              tickLine={false}
              orientation={rtl ? "right" : "left"}
              textAnchor={rtl ? "end" : undefined}
            />
          </>
        ) : (
          <>
            <XAxis
              dataKey={xKey}
              tick={tick}
              axisLine={false}
              tickLine={false}
              interval={0}
              reversed={rtl}
              {...(slanted
                ? {
                    angle: rtl ? 35 : -35,
                    textAnchor: "end",
                    height: 104,
                    tickFormatter: (name: unknown) => {
                      const text = String(name ?? "");
                      return text.length > 24 ? text.slice(0, 23) + "…" : text;
                    },
                  }
                : {})}
            />
            <YAxis
              tickFormatter={fmt}
              allowDecimals={!wholeNumbers}
              tick={tick}
              axisLine={false}
              tickLine={false}
              width={currency ? 84 : 56}
              orientation={rtl ? "right" : "left"}
              textAnchor={rtl ? "end" : undefined}
            />
          </>
        )}
        <Tooltip
          cursor={subtleHover ? false : { fill: "var(--surface-muted)", radius: 8 }}
          animationDuration={150}
          content={(props) => <ChartTip {...(props as object)} nameKey={xKey} format={full} />}
        />
        {bars.map((bar, i) => (
          <Bar
            key={bar.key}
            dataKey={bar.key}
            name={bar.label}
            hide={hidden.has(bar.key)}
            fill={colorAt(i + color)}
            stackId={stacked ? "total" : undefined}
            stroke={stacked ? "var(--surface)" : undefined}
            radius={stacked ? 0 : horizontal ? [0, 6, 6, 0] : [6, 6, 0, 0]}
            maxBarSize={36}
            opacity={faded(bar.key) ? 0.25 : 1}
            animationDuration={650}
          >
            {data.map((row, j) => (
              <Cell
                key={j}
                fill={
                  colorKey
                    ? (TONE_TO_COLOR[String(row[colorKey])] ?? colorAt(j))
                    : stacked
                      ? colorAt(i + color)
                      : "url(#" + id + bar.key + ")"
                }
                fillOpacity={current !== null && current !== j ? 0.45 : 1}
              />
            ))}
          </Bar>
        ))}
      </BarChart>
    </ChartBox>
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
  color = 0,
}: {
  data: Datum[];
  xKey: string;
  areas: Series[];
  currency?: string;
  height?: number;
  wholeNumbers?: boolean;
  subtleHover?: boolean;
  legend?: boolean;
  color?: number;
}) {
  const locale = useLocale();
  const formatLocale = useFormatLocale();
  const id = useId();
  const { hidden, toggle, setPointed, faded } = useSeries(areas);
  const fmt = (v: number) =>
    currency ? formatCompactCurrency(v, currency, formatLocale) : formatNumber(v, formatLocale);
  const full = (v: number) => (currency ? formatCurrency(v, currency, formatLocale) : formatNumber(v, formatLocale));
  return (
    <ChartBox
      height={height}
      legend={
        (legend ?? areas.length > 1) ? (
          <SeriesKey
            series={areas.map((area, i) => ({ ...area, color: colorAt(i + color) }))}
            hidden={hidden}
            onToggle={toggle}
            onPoint={setPointed}
          />
        ) : null
      }
    >
      <AreaChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
        <defs>
          {areas.map((area, i) => (
            <linearGradient key={area.key} id={id + area.key} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={colorAt(i + color)} stopOpacity={0.45} />
              <stop offset="100%" stopColor={colorAt(i + color)} stopOpacity={0.02} />
            </linearGradient>
          ))}
        </defs>
        <CartesianGrid stroke="var(--chart-grid)" strokeDasharray="3 3" vertical={false} />
        <XAxis dataKey={xKey} tick={tick} axisLine={false} tickLine={false} reversed={locale === "ar"} />
        <YAxis
          tickFormatter={fmt}
          allowDecimals={!wholeNumbers}
          tick={tick}
          axisLine={false}
          tickLine={false}
          width={currency ? 84 : 56}
          orientation={locale === "ar" ? "right" : "left"}
          textAnchor={locale === "ar" ? "end" : undefined}
        />
        <Tooltip
          cursor={subtleHover ? false : { stroke: "var(--border-strong)", strokeDasharray: "4 4" }}
          animationDuration={150}
          content={(props) => <ChartTip {...(props as object)} nameKey={xKey} format={full} />}
        />
        {areas.map((area, i) => (
          <Area
            key={area.key}
            type="monotone"
            dataKey={area.key}
            name={area.label}
            hide={hidden.has(area.key)}
            stroke={colorAt(i + color)}
            strokeWidth={2.25}
            opacity={faded(area.key) ? 0.25 : 1}
            fill={"url(#" + id + area.key + ")"}
            activeDot={{ r: 5, stroke: "var(--surface)", strokeWidth: 2 }}
            animationDuration={650}
          />
        ))}
      </AreaChart>
    </ChartBox>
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
  const slices = data.map((row, i) => ({ key: String(i), label: String(row[nameKey] ?? ""), color: colorAt(i) }));
  const { hidden, toggle, setPointed, faded } = useSeries(slices);
  const full = (v: number) => (currency ? formatCurrency(v, currency, formatLocale) : formatNumber(v, formatLocale));
  return (
    <ChartBox
      height={height}
      legend={legend ? <SeriesKey series={slices} hidden={hidden} onToggle={toggle} onPoint={setPointed} /> : undefined}
    >
      <PieChart>
        <Pie
          data={data.map((row, i) => (hidden.has(String(i)) ? { ...row, [valueKey]: 0 } : row))}
          dataKey={valueKey}
          nameKey={nameKey}
          innerRadius="60%"
          outerRadius="88%"
          paddingAngle={2}
          cornerRadius={5}
          stroke="var(--surface)"
          animationDuration={650}
        >
          {data.map((_, i) => (
            <Cell key={i} fill={colorAt(i)} fillOpacity={faded(String(i)) ? 0.25 : 1} />
          ))}
        </Pie>
        <Tooltip content={(props) => <ChartTip {...(props as object)} format={full} />} />
      </PieChart>
    </ChartBox>
  );
}
