"use client";

import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { MultiSelect } from "@/components/ui/controls";
import { Alert } from "@/components/ui/feedback";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { ConfirmDialog } from "@/components/ui/overlay";
import { Select } from "@/components/ui/select";
import { useAction } from "@/hooks/use-action";
import { clearRecordLayout, saveRecordLayout } from "./record-layout-action";
import {
  layoutProblem,
  MAX_LAYOUT_RULES,
  MAX_LAYOUT_SECTIONS,
  type LayoutEntity,
  type LayoutField,
  type LayoutRule,
  type RecordLayout,
} from "./record-layout-model";
import { editableLayout } from "./record-layout-editor-model";

/** Sections, order, visibility, requirements, limits and conditional rules of one record form. */
export function RecordLayoutEditor({
  entity,
  role,
  fields,
  saved,
  inherited,
}: {
  entity: LayoutEntity;
  role: string | null;
  fields: LayoutField[];
  /** The layout stored for exactly this choice, if there is one. */
  saved: RecordLayout | null;
  /** What applies while nothing is stored here. */
  inherited: RecordLayout | null;
}) {
  const t = useTranslations("recordLayouts");
  const tc = useTranslations("common");
  const { run, pending } = useAction();
  const [layout, setLayout] = useState(() => editableLayout(saved ?? inherited, fields, t("standardSection")));
  const [note, setNote] = useState("");
  const byName = new Map(fields.map((field) => [field.name, field]));
  const label = (name: string) => byName.get(name)?.label ?? name;
  const patch = (next: Partial<RecordLayout>) => setLayout((current) => ({ ...current, ...next }));
  const patchSection = (index: number, next: Partial<RecordLayout["sections"][number]>) =>
    patch({ sections: layout.sections.map((section, i) => (i === index ? { ...section, ...next } : section)) });
  const patchRule = (index: number, next: Partial<LayoutRule>) =>
    patch({ rules: layout.rules.map((rule, i) => (i === index ? { ...rule, ...next } : rule)) });
  const toggle = (list: "hidden" | "required", name: string, on: boolean) =>
    patch({ [list]: on ? [...layout[list], name] : layout[list].filter((item) => item !== name) });
  const move = (section: number, index: number, offset: number) => {
    const names = [...layout.sections[section]!.fields];
    const [name] = names.splice(index, 1);
    names.splice(index + offset, 0, name!);
    patchSection(section, { fields: names });
    setNote(t("moved", { field: label(name!), position: index + offset + 1 }));
  };
  const moveSection = (index: number, offset: number) => {
    const sections = [...layout.sections];
    const [section] = sections.splice(index, 1);
    sections.splice(index + offset, 0, section!);
    patch({ sections });
  };
  const place = (name: string, from: number, to: number) =>
    patch({
      sections: layout.sections.map((section, i) =>
        i === from
          ? { ...section, fields: section.fields.filter((item) => item !== name) }
          : i === to
            ? { ...section, fields: [...section.fields, name] }
            : section,
      ),
    });
  const setLimit = (name: string, side: "min" | "max", raw: string) => {
    const value = raw.trim() === "" ? undefined : Number(raw);
    const { [name]: current, ...others } = layout.limits;
    const next = { ...current, [side]: Number.isFinite(value) ? value : undefined };
    patch({
      limits:
        next.min === undefined && next.max === undefined
          ? others
          : {
              ...others,
              [name]: {
                ...(next.min === undefined ? {} : { min: next.min }),
                ...(next.max === undefined ? {} : { max: next.max }),
              },
            },
    });
  };
  const everyField = fields.map((field) => ({ value: field.name, label: field.label }));
  const ready = layout.sections.every((section) => section.title.trim());
  const reversed = Object.values(layout.limits).some(
    ({ min, max }) => min !== undefined && max !== undefined && min > max,
  );
  const problem = !ready
    ? t("sectionNeedsName")
    : reversed
      ? t("limitOrder")
      : layout.rules.some((rule) => rule.when === rule.field)
        ? t("sameField")
        : null;
  const blocked = problem ?? ((code) => (code ? t(`problem.${code}`) : null))(layoutProblem(layout, fields));

  return (
    <div className="space-y-4">
      {!saved ? <Alert>{t(role ? (inherited ? "usesWorkspace" : "usesStandard") : "usesStandard")}</Alert> : null}
      <p className="sr-only" aria-live="polite">
        {note}
      </p>
      {layout.sections.map((section, s) => (
        <Card key={s}>
          <CardBody className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
              <FormField label={t("sectionTitle")} required>
                <Input
                  value={section.title}
                  maxLength={60}
                  onChange={(event) => patchSection(s, { title: event.target.value })}
                />
              </FormField>
              <FormField label={t("sectionTitleAr")}>
                <Input
                  dir="rtl"
                  value={section.titleAr ?? ""}
                  maxLength={60}
                  onChange={(event) => patchSection(s, { titleAr: event.target.value || undefined })}
                />
              </FormField>
              <div className="flex">
                {([-1, 1] as const).map((offset) => (
                  <Button
                    key={offset}
                    type="button"
                    size="icon-sm"
                    variant="ghost"
                    disabled={s + offset < 0 || s + offset >= layout.sections.length}
                    aria-label={t(offset === -1 ? "sectionUp" : "sectionDown", { name: section.title })}
                    onClick={() => moveSection(s, offset)}
                  >
                    {offset === -1 ? <ArrowUp aria-hidden /> : <ArrowDown aria-hidden />}
                  </Button>
                ))}
                <Button
                  type="button"
                  size="icon-sm"
                  variant="ghost"
                  disabled={section.fields.length > 0}
                  aria-label={t("sectionRemove", { name: section.title })}
                  title={section.fields.length ? t("sectionNotEmpty") : undefined}
                  onClick={() => patch({ sections: layout.sections.filter((_, i) => i !== s) })}
                >
                  <Trash2 aria-hidden />
                </Button>
              </div>
            </div>
            {!section.fields.length ? <p className="text-sm text-muted">{t("sectionEmpty")}</p> : null}
            <ul className="divide-y divide-border">
              {section.fields.map((name, index) => {
                const field = byName.get(name)!;
                const hidden = layout.hidden.includes(name);
                const limits = layout.limits[name];
                return (
                  <li key={name} className="grid gap-3 py-3 lg:grid-cols-[minmax(0,1fr)_auto_auto] lg:items-center">
                    <div className="min-w-0">
                      <p className="text-sm font-medium break-words">{field.label}</p>
                      <div className="mt-1 flex flex-wrap gap-4 text-sm">
                        <label className="flex items-center gap-2">
                          <input
                            type="checkbox"
                            className="size-4 accent-primary"
                            aria-label={t("showField", { field: field.label })}
                            checked={!hidden}
                            disabled={field.needed || layout.required.includes(name)}
                            onChange={(event) => toggle("hidden", name, !event.target.checked)}
                          />
                          {t("shown")}
                        </label>
                        {field.kind !== "checkbox" ? (
                          <label className="flex items-center gap-2">
                            <input
                              type="checkbox"
                              className="size-4 accent-primary"
                              aria-label={t("requireField", { field: field.label })}
                              checked={field.needed || layout.required.includes(name)}
                              disabled={field.needed || hidden}
                              onChange={(event) => toggle("required", name, event.target.checked)}
                            />
                            {t("required")}
                          </label>
                        ) : null}
                        {field.needed ? <span className="text-xs text-muted">{t("needed")}</span> : null}
                      </div>
                    </div>
                    <div className="flex flex-wrap items-end gap-2">
                      {field.kind === "number" || field.kind === "text"
                        ? (["min", "max"] as const).map((side) => (
                            <Input
                              key={side}
                              type="number"
                              className="w-28"
                              step={field.kind === "text" ? 1 : "any"}
                              min={field.kind === "text" ? 1 : undefined}
                              placeholder={t(field.kind === "text" ? `length.${side}` : `value.${side}`)}
                              aria-label={t(field.kind === "text" ? `lengthOf.${side}` : `valueFor.${side}`, {
                                field: field.label,
                              })}
                              value={limits?.[side] ?? ""}
                              onChange={(event) => setLimit(name, side, event.target.value)}
                            />
                          ))
                        : null}
                    </div>
                    <div className="flex items-center gap-1">
                      {layout.sections.length > 1 ? (
                        <Select
                          className="w-40"
                          aria-label={t("sectionOf", { field: field.label })}
                          value={String(s)}
                          options={layout.sections.map((item, i) => ({
                            value: String(i),
                            label: item.title.trim() || t("untitled", { number: i + 1 }),
                          }))}
                          onChange={(event) => place(name, s, Number(event.target.value))}
                        />
                      ) : null}
                      {([-1, 1] as const).map((offset) => (
                        <Button
                          key={offset}
                          type="button"
                          size="icon-sm"
                          variant="ghost"
                          disabled={index + offset < 0 || index + offset >= section.fields.length}
                          aria-label={t(offset === -1 ? "fieldUp" : "fieldDown", { field: field.label })}
                          onClick={() => move(s, index, offset)}
                        >
                          {offset === -1 ? <ArrowUp aria-hidden /> : <ArrowDown aria-hidden />}
                        </Button>
                      ))}
                    </div>
                  </li>
                );
              })}
            </ul>
          </CardBody>
        </Card>
      ))}
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={layout.sections.length >= MAX_LAYOUT_SECTIONS}
        onClick={() =>
          patch({
            sections: [
              ...layout.sections,
              { title: t("untitled", { number: layout.sections.length + 1 }), fields: [] },
            ],
          })
        }
      >
        <Plus aria-hidden />
        {t("addSection")}
      </Button>

      <Card>
        <CardHeader title={t("rules")} description={t("rulesNote")} />
        <CardBody className="space-y-4">
          {!layout.rules.length ? <p className="text-sm text-muted">{t("noRules")}</p> : null}
          {layout.rules.map((rule, index) => {
            const choices = byName.get(rule.when)?.options ?? [];
            return (
              <fieldset key={index} className="rounded-lg border border-border p-3">
                <legend className="px-1 text-xs font-medium text-muted">{t("rule", { number: index + 1 })}</legend>
                <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-[1fr_1fr_1fr_1fr_auto] xl:items-end">
                  <FormField label={t("when")}>
                    <Select
                      value={rule.when}
                      options={everyField}
                      onChange={(event) => patchRule(index, { when: event.target.value, is: [] })}
                    />
                  </FormField>
                  {choices.length ? (
                    <FormField label={t("is")} hint={t("isHint")}>
                      <MultiSelect
                        label={t("is")}
                        placeholder={t("anyValue")}
                        value={rule.is}
                        options={choices}
                        onChange={(is) => patchRule(index, { is })}
                      />
                    </FormField>
                  ) : (
                    <p className="self-center text-sm text-muted">{t("hasAnyValue")}</p>
                  )}
                  <FormField label={t("then")}>
                    <Select
                      value={rule.then}
                      options={[
                        { value: "show", label: t("thenShow") },
                        { value: "require", label: t("thenRequire") },
                      ]}
                      onChange={(event) =>
                        patchRule(index, { then: event.target.value === "require" ? "require" : "show" })
                      }
                    />
                  </FormField>
                  <FormField label={t("field")}>
                    <Select
                      value={rule.field}
                      options={everyField}
                      onChange={(event) => patchRule(index, { field: event.target.value })}
                    />
                  </FormField>
                  <Button
                    type="button"
                    size="icon-sm"
                    variant="ghost"
                    aria-label={t("removeRule", { number: index + 1 })}
                    onClick={() => patch({ rules: layout.rules.filter((_, i) => i !== index) })}
                  >
                    <Trash2 aria-hidden />
                  </Button>
                </div>
              </fieldset>
            );
          })}
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={layout.rules.length >= MAX_LAYOUT_RULES || fields.length < 2}
            onClick={() => {
              const optional = fields.find((field) => !field.needed) ?? fields[1]!;
              const when = fields.find((field) => field.options.length && field.name !== optional.name) ?? fields[0]!;
              patch({ rules: [...layout.rules, { when: when.name, is: [], then: "show", field: optional.name }] });
            }}
          >
            <Plus aria-hidden />
            {t("addRule")}
          </Button>
        </CardBody>
      </Card>

      {blocked ? (
        <p role="alert" className="text-sm text-warning">
          {blocked}
        </p>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          loading={pending}
          disabled={Boolean(blocked)}
          onClick={() => void run(() => saveRecordLayout({ entity, role, layout }))}
        >
          {t("save")}
        </Button>
        {saved ? (
          <ConfirmDialog
            trigger={
              <Button type="button" variant="outline" disabled={pending}>
                {t("clear")}
              </Button>
            }
            title={t("clearTitle")}
            body={t(role ? "clearRole" : "clearWorkspace")}
            confirmLabel={t("clear")}
            cancelLabel={tc("cancel")}
            destructive
            onConfirm={() => void run(() => clearRecordLayout({ entity, role }))}
          />
        ) : null}
      </div>
    </div>
  );
}
