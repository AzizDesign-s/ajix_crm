import type { ChartPanelData } from "./workspace-chart-panel";
import { isOptionalPanel, panelBase, panelSettings, type PanelOptions } from "./workspace-widget-layout";

export type PanelRow = { name: string; count: number; value: number; converted: number };
export type PanelPerson = { value: string; label: string };

/** Panels follow the numbers already on the page until one of these is set. */
export function panelNeedsOwnData(id: string, options: PanelOptions | undefined) {
  const settings = panelSettings[panelBase(id)];
  if (settings && isOptionalPanel(id)) return true;
  return Boolean(
    settings &&
    (options?.who ||
      (settings.days && options?.compare) ||
      (settings.days && options?.days) ||
      (settings.metric && options?.metric === "count")),
  );
}

/** Rows from the database, or null when any of them is not what the panel expects. */
export function panelRows(raw: unknown): PanelRow[] | null {
  const rows = (raw as { rows?: unknown } | null)?.rows;
  if (!Array.isArray(rows) || rows.length > 500) return null;
  const number = (value: unknown) => {
    const amount = value === undefined ? 0 : Number(value);
    return Number.isFinite(amount) && amount >= 0 ? amount : NaN;
  };
  const clean = rows.map((row: Record<string, unknown>) => ({
    name: typeof row?.name === "string" ? row.name : "",
    count: number(row?.count),
    value: number(row?.value),
    converted: number(row?.converted),
  }));
  return clean.every((row) => row.name && ![row.count, row.value, row.converted].some(Number.isNaN)) ? clean : null;
}

/** Draws a panel's own rows with the labels the page already prepared for it. */
export function panelData(
  id: string,
  base: ChartPanelData,
  options: PanelOptions,
  rows: readonly PanelRow[],
  text: { deals: string; description?: string },
): ChartPanelData {
  const panel = panelBase(id);
  const shared = { ...base, description: text.description ?? base.description };
  if (panelSettings[panel]?.metric) {
    const counted = options.metric === "count";
    return {
      ...shared,
      rows: rows.map((row) => ({ name: row.name, value: counted ? row.count : row.value })),
      valueLabel: counted ? text.deals : base.valueLabel,
      currency: counted ? undefined : base.currency,
    };
  }
  if (panel === "lead-conversion") {
    const { count = 0, converted = 0 } = rows[0] ?? {};
    return {
      ...shared,
      rows: base.rows.map((row, index) => ({ name: row.name, value: index === 0 ? converted : count - converted })),
      stack: base.stack && {
        series: base.stack.series,
        rows: base.stack.rows.map((row) => ({ name: row.name!, converted, open: count - converted })),
      },
    };
  }
  return {
    ...shared,
    rows: rows.map((row) => ({ name: row.name, value: row.count })),
    stack: base.stack && {
      series: base.stack.series,
      rows: rows.map((row) => ({ name: row.name, converted: row.converted, open: row.count - row.converted })),
    },
  };
}

/** The one number a panel stands for. The monthly chart is measured on the current month only. */
export function panelTotal(id: string, rows: ChartPanelData["rows"], now = new Date()) {
  const panel = panelBase(id);
  return panel === "won-trend"
    ? (rows.find((row) => row.name === now.toISOString().slice(0, 7))?.value ?? 0)
    : panel === "lead-conversion"
      ? (rows[0]?.value ?? 0)
      : rows.reduce((sum, row) => sum + row.value, 0);
}

/** Change against the period before; no percentage when that period was empty. */
export function panelChange(current: number, previous: number) {
  return previous > 0 ? Math.round(((current - previous) / previous) * 100) : null;
}

/** How far a panel is towards its target. */
export function panelProgress(
  id: string,
  rows: ChartPanelData["rows"],
  options: Pick<PanelOptions, "target" | "warn"> | undefined,
  now = new Date(),
) {
  const target = options?.target;
  if (!target) return null;
  const actual = panelTotal(id, rows, now);
  const percent = Math.floor((actual / target) * 100);
  const state = percent >= 100 ? "met" : options.warn && percent < options.warn ? "low" : "progress";
  return { actual, target, percent, state } as const;
}
