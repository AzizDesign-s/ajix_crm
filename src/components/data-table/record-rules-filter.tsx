"use client";

import { ListFilter, Plus, Trash2, Zap } from "lucide-react";
import { useTranslations } from "next-intl";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { DateInput, Input } from "@/components/ui/input";
import { DropdownMenu, Modal } from "@/components/ui/overlay";
import { Select, type Option } from "@/components/ui/select";
import {
  emptyRules,
  QUICK_RULES,
  RULE_FIELDS,
  RULE_GROUPS,
  RULE_OPERATORS,
  ruleNeedsValue,
  RULES_PER_GROUP,
  RULES_KEY,
  parseRules,
  setRules,
  UNIT_KEY,
  type RecordRule,
  type RecordRules,
  type RuleMode,
  type RuleOperator,
  type RuleTable,
} from "@/lib/record-rules";
import { pendingListQuery, rememberListQuery } from "./pending-list-query";

export type RecordRulesPanel = {
  table: RuleTable;
  fields: string[];
  units: { kind: "team" | "department" | "branch"; options: Option[] }[];
  unit: string;
  applied: RecordRules;
  invalid: boolean;
  today: string;
};

const NO_FIELDS: ReadonlySet<string> = new Set();

export function RecordRulesFilter({ table, fields, units, unit, applied, invalid, today }: RecordRulesPanel) {
  const t = useTranslations("recordRules");
  const tc = useTranslations("common");
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<RecordRules>(applied);
  const [draftUnit, setDraftUnit] = useState(unit);
  if (!fields.length) return null;
  const first = fields[0]!;
  const typeOf = (field: string) => RULE_FIELDS[table][field]!.type;
  const newRule = (field = first): RecordRule => ({
    field,
    op: RULE_OPERATORS[typeOf(field)][0],
    value: typeOf(field) === "choice" ? (RULE_FIELDS[table][field]!.options?.[0] ?? "") : "",
  });
  const count = applied.groups.reduce((total, group) => total + group.rules.length, 0) + (unit ? 1 : 0);
  // The panel opens with one empty condition. Choosing only a team should not require removing it first.
  const only = draft.groups.length === 1 && draft.groups[0]!.rules.length === 1 ? draft.groups[0]!.rules[0]! : null;
  const untouched = Boolean(draftUnit && only && ruleNeedsValue(only.op) && !only.value.trim());
  const filled = untouched ? [] : draft.groups.filter((group) => group.rules.length);
  const query = setRules("", { mode: draft.mode, groups: filled });
  const complete =
    !filled.length ||
    // The same parser the server uses, so an unfinished condition can never be applied.
    parseRules(new URLSearchParams(query), table, NO_FIELDS).ok;
  const current = params.toString();
  const base = () => pendingListQuery(pathname, current);
  const go = (search: string) => {
    rememberListQuery(pathname, current, search);
    router.push(pathname + "?" + search, { scroll: false });
  };
  const apply = (rules: RecordRules | null, nextUnit: string) => {
    const next = new URLSearchParams(setRules(base(), rules));
    next.delete(UNIT_KEY);
    if (nextUnit) next.set(UNIT_KEY, nextUnit);
    go(next.toString());
    setOpen(false);
  };
  const changeGroup = (
    index: number,
    change: (group: RecordRules["groups"][number]) => RecordRules["groups"][number],
  ) => setDraft({ ...draft, groups: draft.groups.map((group, i) => (i === index ? change(group) : group)) });
  const changeRule = (groupIndex: number, ruleIndex: number, next: RecordRule | null) =>
    changeGroup(groupIndex, (group) => ({
      ...group,
      rules: next
        ? group.rules.map((rule, i) => (i === ruleIndex ? next : rule))
        : group.rules.filter((_, i) => i !== ruleIndex),
    }));
  const modes = [
    { value: "all", label: t("matchAll") },
    { value: "any", label: t("matchAny") },
  ];
  const quick = QUICK_RULES[table].filter((item) => item.rules(today).every((rule) => fields.includes(rule.field)));
  const choiceLabel = (value: string) => (/^\d/.test(value) ? value : t(`choice.${value}` as "choice.low"));

  return (
    <>
      {quick.length ? (
        <DropdownMenu
          align="end"
          trigger={
            <Button type="button" variant="outline" size="sm">
              <Zap aria-hidden />
              {t("quick")}
            </Button>
          }
          items={quick.map((item) => ({
            label: t(`quickItem.${item.key}` as "quickItem.recent"),
            onSelect: () => go(setRules(base(), { mode: "all", groups: [{ mode: "all", rules: item.rules(today) }] })),
          }))}
        />
      ) : null}
      <Modal
        size="lg"
        open={open}
        onOpenChange={(next) => {
          if (next) {
            setDraft(applied.groups.length ? applied : { mode: "all", groups: [{ mode: "all", rules: [newRule()] }] });
            setDraftUnit(unit);
          }
          setOpen(next);
        }}
        title={t("title")}
        description={t("description")}
        trigger={
          <Button type="button" variant="outline" size="sm">
            <ListFilter aria-hidden />
            {t("title")}
            {count ? (
              <span className="rounded-full bg-primary-soft px-1.5 text-xs text-primary-soft-foreground">{count}</span>
            ) : null}
          </Button>
        }
        footer={
          <>
            <Button
              type="button"
              variant="ghost"
              disabled={!params.has(RULES_KEY) && !params.has(UNIT_KEY)}
              onClick={() => apply(null, "")}
            >
              {t("clear")}
            </Button>
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>
              {tc("cancel")}
            </Button>
            <Button
              type="button"
              disabled={!complete}
              onClick={() => apply(filled.length ? { mode: draft.mode, groups: filled } : null, draftUnit)}
            >
              {t("apply")}
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          {invalid ? (
            <p role="alert" className="text-sm text-danger">
              {t("invalid")}
            </p>
          ) : null}
          {units.length ? (
            <FormField label={t("unit")} hint={t("unitHint")}>
              <select
                className="h-9 w-full rounded-md border border-border-strong bg-surface px-2 text-sm"
                value={draftUnit}
                onChange={(event) => setDraftUnit(event.target.value)}
              >
                <option value="">{tc("all")}</option>
                {units.map(({ kind, options }) => (
                  <optgroup key={kind} label={t(`unitKind.${kind}`)}>
                    {options.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </optgroup>
                ))}
              </select>
            </FormField>
          ) : null}
          {draft.groups.length > 1 ? (
            <FormField label={t("betweenGroups")}>
              <Select
                value={draft.mode}
                options={modes}
                onChange={(event) => setDraft({ ...draft, mode: event.target.value as RuleMode })}
              />
            </FormField>
          ) : null}
          {draft.groups.map((group, groupIndex) => (
            <fieldset key={groupIndex} className="space-y-3 rounded-lg border border-border p-3">
              <legend className="px-1 text-xs font-medium text-muted">{t("group", { number: groupIndex + 1 })}</legend>
              {group.rules.length > 1 ? (
                <Select
                  aria-label={t("withinGroup")}
                  value={group.mode}
                  options={modes}
                  onChange={(event) =>
                    changeGroup(groupIndex, (current) => ({ ...current, mode: event.target.value as RuleMode }))
                  }
                />
              ) : null}
              {group.rules.map((rule, ruleIndex) => {
                const type = typeOf(rule.field);
                const update = (patch: Partial<RecordRule>) => changeRule(groupIndex, ruleIndex, { ...rule, ...patch });
                return (
                  <div key={ruleIndex} className="grid items-center gap-2 sm:grid-cols-[1fr_1fr_1fr_auto]">
                    <Select
                      aria-label={t("field")}
                      value={rule.field}
                      options={fields.map((value) => ({ value, label: t(`fields.${value}` as "fields.name") }))}
                      onChange={(event) => changeRule(groupIndex, ruleIndex, newRule(event.target.value))}
                    />
                    <Select
                      aria-label={t("condition")}
                      value={rule.op}
                      options={RULE_OPERATORS[type].map((value) => ({ value, label: t(`operators.${value}`) }))}
                      onChange={(event) => {
                        const op = event.target.value as RuleOperator;
                        update({
                          op,
                          value: !ruleNeedsValue(op) ? "" : rule.value || newRule(rule.field).value,
                        });
                      }}
                    />
                    {!ruleNeedsValue(rule.op) ? (
                      <span />
                    ) : type === "choice" ? (
                      <Select
                        aria-label={t("value")}
                        value={rule.value}
                        options={(RULE_FIELDS[table][rule.field]!.options ?? []).map((value) => ({
                          value,
                          label: choiceLabel(value),
                        }))}
                        onChange={(event) => update({ value: event.target.value })}
                      />
                    ) : type === "date" || type === "time" ? (
                      <DateInput
                        aria-label={t("value")}
                        value={rule.value}
                        onChange={(event) => update({ value: event.target.value })}
                      />
                    ) : (
                      <Input
                        aria-label={t("value")}
                        type={type === "number" ? "number" : "text"}
                        inputMode={type === "number" ? "decimal" : undefined}
                        step="any"
                        maxLength={80}
                        value={rule.value}
                        onChange={(event) => update({ value: event.target.value })}
                      />
                    )}
                    <Button
                      type="button"
                      size="icon-sm"
                      variant="ghost"
                      aria-label={t("removeCondition")}
                      onClick={() => {
                        if (group.rules.length > 1) changeRule(groupIndex, ruleIndex, null);
                        else setDraft({ ...draft, groups: draft.groups.filter((_, i) => i !== groupIndex) });
                      }}
                    >
                      <Trash2 aria-hidden />
                    </Button>
                  </div>
                );
              })}
              <Button
                type="button"
                size="sm"
                variant="ghost"
                disabled={group.rules.length >= RULES_PER_GROUP}
                onClick={() =>
                  changeGroup(groupIndex, (current) => ({ ...current, rules: [...current.rules, newRule()] }))
                }
              >
                <Plus aria-hidden />
                {t("addCondition")}
              </Button>
            </fieldset>
          ))}
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={draft.groups.length >= RULE_GROUPS}
            onClick={() =>
              setDraft({
                ...(draft.groups.length ? draft : emptyRules),
                groups: [...draft.groups, { mode: "all", rules: [newRule()] }],
              })
            }
          >
            <Plus aria-hidden />
            {t("addGroup")}
          </Button>
          <p className="text-xs text-muted">{t("note")}</p>
        </div>
      </Modal>
    </>
  );
}
