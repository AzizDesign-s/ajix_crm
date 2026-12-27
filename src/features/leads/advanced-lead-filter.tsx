"use client";
import { ListFilter } from "lucide-react";
import { useLocale } from "next-intl";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Popover } from "@/components/ui/overlay";
import type { Option } from "@/components/ui/select";
import { emptyLeadGroup, setLeadAdvancedFilter, type LeadAdvancedGroup } from "./advanced-lead-filter-model";

export function AdvancedLeadFilter({
  statuses,
  priorities,
  applied,
  invalid,
}: {
  statuses: Option[];
  priorities: Option[];
  applied: LeadAdvancedGroup;
  invalid: boolean;
}) {
  const ar = useLocale() === "ar";
  const t = (en: string, arabic: string) => (ar ? arabic : en);
  const path = usePathname();
  const params = useSearchParams();
  const router = useRouter();
  const [draft, setDraft] = useState(applied);
  const enabled = Boolean(statuses.length || priorities.length);
  if (!enabled && !invalid) return null;
  const active = invalid || applied.status || applied.priority;
  const title = t("Advanced filters", "عوامل التصفية المتقدمة");
  const apply = (next?: LeadAdvancedGroup) => {
    setDraft(next ?? emptyLeadGroup);
    router.push(path + "?" + setLeadAdvancedFilter(params.toString(), next), { scroll: false });
  };
  const field = "w-full rounded-md border border-border bg-surface px-2 py-1.5";
  return (
    <Popover
      align="end"
      label={title}
      className="w-72 max-w-[calc(100vw-1rem)]"
      trigger={
        <Button type="button" variant="outline" size="sm">
          <ListFilter aria-hidden />
          {title}
          {active ? t(" (applied)", " (مطبّقة)") : ""}
        </Button>
      }
    >
      <form
        onSubmit={(event) => {
          event.preventDefault();
          apply(draft);
        }}
        className="space-y-2 text-sm"
      >
        <p className="text-xs text-muted">
          {t(
            "This group narrows the current list in addition to the regular filters. Named views don’t save this group.",
            "تضيّق هذه المجموعة القائمة الحالية بالإضافة إلى عوامل التصفية العادية. لا تُحفظ المجموعة في العروض المسماة.",
          )}
        </p>
        {invalid ? (
          <p role="alert" className="text-xs text-danger">
            {t(
              "Some conditions are no longer available. Clear the group or choose new conditions.",
              "بعض الشروط غير متاحة. امسح المجموعة أو اختر شروطاً جديدة.",
            )}
          </p>
        ) : null}
        {enabled ? (
          <>
            <label className="grid gap-1">
              {t("Match conditions", "مطابقة الشروط")}
              <select
                className={field}
                value={draft.mode}
                onChange={(event) => setDraft({ ...draft, mode: event.target.value === "any" ? "any" : "all" })}
              >
                <option value="all">{t("All (AND)", "جميع الشروط (و)")}</option>
                <option value="any">{t("Any (OR)", "أي شرط (أو)")}</option>
              </select>
            </label>
            {statuses.length ? (
              <label className="grid gap-1">
                {t("Lead status", "حالة العميل المحتمل")}
                <select
                  className={field}
                  value={draft.status}
                  onChange={(event) => setDraft({ ...draft, status: event.target.value })}
                >
                  <option value="">{t("Not set", "غير محدد")}</option>
                  {statuses.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </label>
            ) : null}
            {priorities.length ? (
              <label className="grid gap-1">
                {t("Priority", "الأولوية")}
                <select
                  className={field}
                  value={draft.priority}
                  onChange={(event) => setDraft({ ...draft, priority: event.target.value })}
                >
                  <option value="">{t("Not set", "غير محدد")}</option>
                  {priorities.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </label>
            ) : null}
          </>
        ) : null}
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="ghost" size="sm" disabled={!active} onClick={() => apply()}>
            {t("Clear group", "مسح المجموعة")}
          </Button>
          {enabled ? (
            <Button type="submit" size="sm" disabled={!draft.status && !draft.priority}>
              {t("Apply group", "تطبيق المجموعة")}
            </Button>
          ) : null}
        </div>
      </form>
    </Popover>
  );
}
