"use client";

import { useTranslations } from "next-intl";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import type { NumberCard } from "./workspace-number-cards";
import { panelRowLimits, plainPanels, type PanelOptions } from "./workspace-widget-layout";

/** Settings for number cards, lists and the other panels that have no chart. */
export function WorkspacePlainPanelOptions({
  id,
  label,
  options,
  cards,
  onChange,
}: {
  id: string;
  label: string;
  options: PanelOptions;
  cards: readonly NumberCard[];
  onChange: (options: PanelOptions) => void;
}) {
  const t = useTranslations("dashboardPanels");
  const kind = plainPanels[id];
  const skip = options.skip ?? [];
  const shown = cards.filter((card) => !skip.includes(card.id));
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
      {kind === "rows" ? (
        <FormField label={t("rows")}>
          <Select
            value={String(options.rows ?? "")}
            options={[
              { value: "", label: t("rowsStandard") },
              ...panelRowLimits.map((rows) => ({ value: String(rows), label: t("rowsUpTo", { count: rows }) })),
            ]}
            onChange={(event) =>
              onChange({ ...options, rows: panelRowLimits.find((rows) => String(rows) === event.target.value) })
            }
          />
        </FormField>
      ) : null}
      {kind === "cards" && cards.length > 1 ? (
        <fieldset className="space-y-1">
          <legend className="text-sm font-medium">{t("cards")}</legend>
          {cards.map((card) => {
            const visible = !skip.includes(card.id);
            return (
              <label key={card.id} className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  className="size-4 accent-primary"
                  checked={visible}
                  disabled={visible && shown.length === 1}
                  onChange={(event) =>
                    onChange({
                      ...options,
                      skip: event.target.checked ? skip.filter((item) => item !== card.id) : [...skip, card.id],
                    })
                  }
                />
                {card.label}
              </label>
            );
          })}
        </fieldset>
      ) : null}
    </div>
  );
}
