"use client";

import { Copy, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import type { PanelPerson } from "./workspace-panel-model";
import {
  chartTypesFor,
  MAX_PANEL_TARGET,
  panelBase,
  panelDays,
  panelSettings,
  type PanelOptions,
} from "./workspace-widget-layout";

/** Everything one panel can have of its own, and an optional second copy of it. */
export function WorkspacePanelOptions({
  id,
  label,
  options,
  people,
  hasCopy,
  onChange,
  onCopy,
  onRemove,
}: {
  id: string;
  label: string;
  options: PanelOptions;
  /** Empty when this person may not filter these records by owner. */
  people: readonly PanelPerson[];
  hasCopy: boolean;
  onChange: (options: PanelOptions) => void;
  onCopy: () => void;
  onRemove: () => void;
}) {
  const t = useTranslations("dashboardPanels");
  const types = chartTypesFor(id);
  const chart = options.chart ?? types[0]!;
  const isCopy = panelBase(id) !== id;
  const settings = panelSettings[panelBase(id)]!;
  const number = (raw: string) => (raw.trim() && Number.isFinite(Number(raw)) ? Number(raw) : undefined);
  return (
    <div className="space-y-2 rounded-md border border-border p-2">
      <FormField label={t("title")}>
        <Input
          defaultValue={options.title ?? ""}
          placeholder={label}
          maxLength={60}
          onBlur={(event) => onChange({ ...options, title: event.target.value.trim() || undefined })}
        />
      </FormField>
      <FormField label={t("chart")}>
        <Select
          value={chart}
          options={types.map((type) => ({ value: type, label: t(`type.${type}`) }))}
          onChange={(event) =>
            onChange({ ...options, chart: types.find((type) => type === event.target.value) ?? types[0] })
          }
        />
      </FormField>
      {chart === "donut" || chart === "bar" || chart === "stacked" || chart === "line" ? (
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            className="size-4 accent-primary"
            checked={options.legend ?? true}
            onChange={(event) => onChange({ ...options, legend: event.target.checked })}
          />
          {t("legend")}
        </label>
      ) : null}
      {settings.metric ? (
        <FormField label={t("metric")}>
          <Select
            value={options.metric ?? "value"}
            options={[
              { value: "value", label: t("metricValue") },
              { value: "count", label: t("metricCount") },
            ]}
            onChange={(event) => onChange({ ...options, metric: event.target.value === "count" ? "count" : undefined })}
          />
        </FormField>
      ) : null}
      {settings.days ? (
        <FormField label={t("period")}>
          <Select
            value={String(options.days ?? "")}
            options={[
              { value: "", label: t("samePeriod") },
              ...panelDays.map((day) => ({ value: String(day), label: t("lastDays", { days: day }) })),
            ]}
            onChange={(event) =>
              onChange({ ...options, days: panelDays.find((day) => String(day) === event.target.value) })
            }
          />
        </FormField>
      ) : null}
      {settings.days ? (
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            className="size-4 accent-primary"
            checked={options.compare ?? false}
            onChange={(event) => onChange({ ...options, compare: event.target.checked || undefined })}
          />
          {t("compare")}
        </label>
      ) : null}
      {people.length || options.who ? (
        <FormField label={t("who")}>
          <Select
            value={options.who ?? ""}
            options={[
              { value: "", label: t("everyone") },
              ...people,
              ...(options.who && !people.some((person) => person.value === options.who)
                ? [{ value: options.who, label: t("unknownWho") }]
                : []),
            ]}
            onChange={(event) => onChange({ ...options, who: event.target.value || undefined })}
          />
        </FormField>
      ) : null}
      <FormField label={t("target")} hint={t(`targetHint.${panelBase(id) as "pipeline"}`)}>
        <Input
          key={"target" + (options.target ?? "")}
          type="number"
          inputMode="decimal"
          min={0}
          max={MAX_PANEL_TARGET}
          step="any"
          defaultValue={options.target ?? ""}
          onBlur={(event) => onChange({ ...options, target: number(event.target.value) })}
        />
      </FormField>
      {options.target ? (
        <FormField label={t("warn")} hint={t("warnHint")}>
          <Input
            key={"warn" + (options.warn ?? "")}
            type="number"
            inputMode="numeric"
            min={1}
            max={99}
            step={1}
            defaultValue={options.warn ?? ""}
            onBlur={(event) => onChange({ ...options, warn: number(event.target.value) })}
          />
        </FormField>
      ) : null}
      {isCopy ? (
        <Button type="button" size="sm" variant="danger-outline" onClick={onRemove}>
          <Trash2 aria-hidden />
          {t("remove")}
        </Button>
      ) : !hasCopy ? (
        <Button type="button" size="sm" variant="outline" onClick={onCopy}>
          <Copy aria-hidden />
          {t("copy")}
        </Button>
      ) : null}
    </div>
  );
}
