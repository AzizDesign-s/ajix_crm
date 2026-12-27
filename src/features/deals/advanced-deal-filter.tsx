"use client";
import { ListFilter } from "lucide-react";
import { useLocale } from "next-intl";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { DateInput } from "@/components/ui/input";
import { Popover } from "@/components/ui/overlay";
import type { Option } from "@/components/ui/select";
import {
  emptyDealGroup,
  setDealFilterGroup,
  validDealCloseRange,
  type DealFilterGroup,
} from "./advanced-deal-filter-model";

export function AdvancedDealFilter({
  statuses,
  stages,
  dates,
  applied,
  invalid,
}: {
  statuses: Option[];
  stages: Option[];
  dates: boolean;
  applied: DealFilterGroup;
  invalid: boolean;
}) {
  const ar = useLocale() === "ar";
  const t = (en: string, arabic: string) => (ar ? arabic : en);
  const path = usePathname();
  const router = useRouter();
  const query = useSearchParams();
  const [draft, setDraft] = useState(applied);
  const enabled = Boolean(statuses.length || stages.length || dates);
  const active = Boolean(applied.status || applied.stage || applied.from || invalid);
  const title = t("Advanced filters", "عوامل التصفية المتقدمة");
  if (!enabled && !active) return null;
  const apply = (group?: DealFilterGroup) => {
    setDraft(group ?? emptyDealGroup);
    router.push(path + "?" + setDealFilterGroup(query.toString(), group), { scroll: false });
  };
  const valid =
    Boolean(draft.status || draft.stage || draft.from || draft.to) &&
    (!(draft.from || draft.to) || validDealCloseRange(draft.from, draft.to));
  const select = "h-9 w-full rounded-md border border-border bg-surface px-2";
  const options = (key: "status" | "stage", values: Option[]) =>
    values.length ? (
      <label className="grid gap-1">
        {key === "status" ? t("Deal status", "حالة الصفقة") : t("Pipeline stage", "مرحلة خط الصفقات")}
        <select
          className={select}
          value={draft[key]}
          onChange={(event) => setDraft({ ...draft, [key]: event.target.value })}
        >
          <option value="">{t("Not set", "غير محدد")}</option>
          {values.map(({ value, label }) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </label>
    ) : null;
  return (
    <Popover
      align="end"
      label={title}
      className="w-80 max-w-[calc(100vw-1.5rem)]"
      trigger={
        <Button type="button" size="sm" variant="outline">
          <ListFilter aria-hidden />
          {title}
          {active ? t(" (applied)", " (مطبّقة)") : ""}
        </Button>
      }
    >
      <form
        className="space-y-2 text-sm"
        onSubmit={(event) => {
          event.preventDefault();
          if (valid) apply(draft);
        }}
      >
        <p className="text-xs text-muted">
          {t(
            "This group applies in addition to the table’s regular filters.",
            "تُطبّق هذه المجموعة بالإضافة إلى عوامل التصفية العادية.",
          )}
        </p>
        {invalid ? (
          <p role="alert" className="text-xs text-danger">
            {t(
              "Some conditions are invalid or no longer available. Clear the group or choose again.",
              "بعض الشروط غير صالحة أو غير متاحة. امسح المجموعة أو اختر من جديد.",
            )}
          </p>
        ) : null}
        {enabled ? (
          <>
            <label className="grid gap-1">
              {t("Match conditions", "مطابقة الشروط")}
              <select
                className={select}
                value={draft.mode}
                onChange={(event) => setDraft({ ...draft, mode: event.target.value === "any" ? "any" : "all" })}
              >
                <option value="all">{t("All (AND)", "جميع الشروط (و)")}</option>
                <option value="any">{t("Any (OR)", "أي شرط (أو)")}</option>
              </select>
            </label>
            {options("status", statuses)}
            {options("stage", stages)}
            {dates ? (
              <fieldset className="space-y-1">
                <legend>{t("Expected close date", "تاريخ الإغلاق المتوقع")}</legend>
                <label className="grid gap-1">
                  {t("From", "من")}
                  <DateInput
                    value={draft.from}
                    onChange={(event) => setDraft({ ...draft, from: event.target.value })}
                  />
                </label>
                <label className="grid gap-1">
                  {t("Through", "حتى")}
                  <DateInput value={draft.to} onChange={(event) => setDraft({ ...draft, to: event.target.value })} />
                </label>
                <p className="text-xs text-muted">
                  {t(
                    "Set both dates, up to 365 days inclusive. The interval is one condition.",
                    "حدد التاريخين، حتى 365 يوماً شاملة. النطاق شرط واحد.",
                  )}
                </p>
              </fieldset>
            ) : null}
          </>
        ) : null}
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="ghost" size="sm" disabled={!active} onClick={() => apply()}>
            {t("Clear group", "مسح المجموعة")}
          </Button>
          {enabled ? (
            <Button type="submit" size="sm" disabled={!valid}>
              {t("Apply group", "تطبيق المجموعة")}
            </Button>
          ) : null}
        </div>
      </form>
    </Popover>
  );
}
