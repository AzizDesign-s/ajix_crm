"use client";

import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { useFormatLocale } from "@/components/format-locale";
import { ChartCard } from "@/components/ui/card";
import { cn, formatCurrency, formatNumber } from "@/lib/utils";
import { loadDashboardPanel } from "./workspace-panel-action";
import {
  panelChange,
  panelData,
  panelNeedsOwnData,
  panelProgress,
  panelTotal,
  type PanelPerson,
  type PanelRow,
} from "./workspace-panel-model";
import { WorkspacePanelTools } from "./workspace-panel-tools";
import { WorkspaceChartPanel, type ChartPanelData } from "./workspace-chart-panel";
import {
  chartTypesFor,
  isOptionalPanel,
  panelBase,
  panelSettings,
  type PanelDays,
  type PanelOptions,
} from "./workspace-widget-layout";

/** A chart panel with the reader's own title, chart, measure, period, people and target. */
export function WorkspaceConfiguredPanel({
  id,
  title,
  options = {},
  base,
  days,
  people,
  version,
  canExport,
}: {
  id: string;
  title: string;
  options?: PanelOptions;
  base: ChartPanelData;
  /** The period chosen for the whole dashboard. */
  days: number;
  people: readonly PanelPerson[];
  /** Changes whenever the page fetched its data again. */
  version: string;
  canExport: boolean;
}) {
  const t = useTranslations("dashboardPanels");
  const locale = useFormatLocale();
  const panel = panelBase(id);
  const [refreshed, setRefreshed] = useState(0);
  const own = panelNeedsOwnData(id, options) || refreshed > 0;
  const period = options.days ?? days;
  const who = options.who;
  const compare = Boolean(options.compare && panelSettings[panel]?.days);
  const key = [panel, period, who ?? "", compare, refreshed, version].join("|");
  const [loaded, setLoaded] = useState<{ key: string; rows: PanelRow[] | null; previous?: PanelRow[] | null } | null>(
    null,
  );
  useEffect(() => {
    if (!own) return;
    let current = true;
    loadDashboardPanel({ panel, days: period as PanelDays, ...(who ? { who } : {}), ...(compare ? { compare } : {}) })
      .then(
        (result) =>
          current && setLoaded(result.ok ? { key, rows: result.rows, previous: result.previous } : { key, rows: null }),
      )
      .catch(() => current && setLoaded({ key, rows: null }));
    return () => {
      current = false;
    };
  }, [own, panel, period, who, compare, key]);

  const ready = loaded?.key === key ? loaded : null;
  const actions = (
    <>
      {base.actions}
      <WorkspacePanelTools
        id={id}
        title={title}
        days={period}
        who={who}
        canExport={canExport}
        onRefresh={() => setRefreshed((count) => count + 1)}
      />
    </>
  );
  if (own && !ready?.rows)
    return (
      <ChartCard className="min-w-0" title={title} actions={actions}>
        <p
          role={ready ? "alert" : "status"}
          className={cn("py-8 text-center text-sm", ready ? "text-danger" : "text-muted")}
        >
          {t(ready ? "failed" : "loading")}
        </p>
      </ChartCard>
    );
  const notes = [
    panelSettings[panel]?.days && (options.days || isOptionalPanel(id)) ? t("lastDays", { days: period }) : null,
    who ? t("onlyWho", { name: people.find((person) => person.value === who)?.label ?? t("unknownWho") }) : null,
  ].filter(Boolean);
  const known: Record<string, string> = { Unspecified: t("unspecified"), Other: t("other") };
  const draw = (rows: PanelRow[]) =>
    panelData(
      id,
      base,
      options,
      isOptionalPanel(id) ? rows.map((row) => ({ ...row, name: known[row.name] ?? row.name })) : rows,
      { deals: t("deals"), description: notes.join(" · ") || undefined },
    );
  const data = { ...(own && ready?.rows ? draw(ready.rows) : base), actions };
  const before = compare && ready?.previous ? panelTotal(id, draw(ready.previous).rows) : null;
  const now = panelTotal(id, data.rows);
  const change = before === null ? null : panelChange(now, before);
  const progress = panelProgress(id, data.rows, options);
  const show = (value: number) =>
    data.currency ? formatCurrency(value, data.currency, locale) : formatNumber(value, locale);
  return (
    <WorkspaceChartPanel
      title={title}
      chart={options.chart ?? chartTypesFor(id)[0]!}
      legend={options.legend}
      data={data}
      footer={
        <>
          {compare ? (
            <p className="mt-4 border-t border-border pt-3 text-xs text-muted">
              {before === null
                ? t("compareFailed")
                : t("compared", { now: show(now), before: show(before), days: period })}
              {change === null ? null : (
                <bdi className="ms-1 font-medium text-foreground">
                  {(change > 0 ? "+" : "") + formatNumber(change, locale) + "%"}
                </bdi>
              )}
            </p>
          ) : null}
          {progress ? (
            <div className="mt-4 border-t border-border pt-3 text-xs">
              <div className="flex flex-wrap justify-between gap-2">
                <span>
                  {t(`progress.${panel as "pipeline"}`)}:{" "}
                  <bdi className="tabular font-medium">
                    {t("ofTarget", {
                      actual: show(progress.actual),
                      target: show(progress.target),
                      percent: formatNumber(progress.percent, locale),
                    })}
                  </bdi>
                </span>
                <span
                  className={
                    progress.state === "met"
                      ? "text-success"
                      : progress.state === "low"
                        ? "font-medium text-warning"
                        : "text-muted"
                  }
                >
                  {t(`state.${progress.state}`)}
                </span>
              </div>
              <div aria-hidden className="mt-2 h-2 overflow-hidden rounded-full bg-surface-muted">
                <div
                  className={cn(
                    "h-full rounded-full",
                    progress.state === "met" ? "bg-success" : progress.state === "low" ? "bg-warning" : "bg-primary",
                  )}
                  style={{ width: `${Math.min(100, progress.percent)}%` }}
                />
              </div>
            </div>
          ) : null}
        </>
      }
    />
  );
}
