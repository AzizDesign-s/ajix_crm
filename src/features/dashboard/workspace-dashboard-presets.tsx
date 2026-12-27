"use client";

import { useLocale } from "next-intl";
import { useId, useState, useSyncExternalStore } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  addDashboardPreset,
  changeDashboardPreset,
  type DashboardPreset,
  dashboardPresetKey,
  dashboardPresetLimit,
  readDashboardPresets,
  type DashboardLayout,
} from "./workspace-dashboard-presets-model";

const changeEvent = "ajix-dashboard-presets-change";
const serverSnapshot = () => null;
function subscribe(listener: () => void) {
  window.addEventListener("storage", listener);
  window.addEventListener(changeEvent, listener);
  return () => {
    window.removeEventListener("storage", listener);
    window.removeEventListener(changeEvent, listener);
  };
}
export function WorkspaceDashboardPresets({
  scope,
  permitted,
  current,
  apply,
}: {
  scope: string;
  permitted: readonly string[];
  current: DashboardLayout;
  apply: (layout: DashboardLayout) => void;
}) {
  const ar = useLocale() === "ar";
  const t = (en: string, arabic: string) => (ar ? arabic : en);
  const key = dashboardPresetKey(scope);
  const raw = useSyncExternalStore(
    subscribe,
    () => {
      try {
        return localStorage.getItem(key);
      } catch {
        return "";
      }
    },
    serverSnapshot,
  );
  const presets = readDashboardPresets(raw, permitted);
  const [name, setName] = useState("");
  const [selectedName, select] = useState("");
  const [deleting, confirmDelete] = useState("");
  const [change, setChange] = useState<{
    operation: "rename" | "duplicate" | "delete";
    expected: DashboardPreset;
  } | null>(null);
  const [changeName, setChangeName] = useState("");
  const changeInputId = useId();
  const [feedback, setFeedback] = useState<{ label: string; error?: boolean }>();
  const inputId = useId();
  const selectId = useId();
  const selected = presets?.find((preset) => preset.name === selectedName);
  const failed = t(
    "Browser layouts are unavailable. Existing data was not changed.",
    "عروض المتصفح غير متاحة. لم تتغير البيانات الحالية.",
  );
  function write(mode: "save" | "delete" | "rename" | "duplicate") {
    try {
      const latest = readDashboardPresets(localStorage.getItem(key), permitted);
      if (!latest) return setFeedback({ label: failed, error: true });

      if (mode !== "save" && (!change || change.operation !== mode)) return;
      const result =
        mode === "save"
          ? addDashboardPreset(latest, name, current, permitted)
          : changeDashboardPreset(latest, change!.expected, mode, changeName, permitted);
      if (!result.presets)
        return setFeedback({
          error: true,
          label: {
            name: t(
              "Use a name starting with a letter, up to 40 characters.",
              "استخدم اسماً يبدأ بحرف ولا يتجاوز 40 حرفاً.",
            ),
            limit: t("Delete a layout before adding another.", "احذف تخطيطاً قبل إضافة آخر."),
            conflict: t(
              "The saved layout changed in another tab. Select it again.",
              "تغير التخطيط المحفوظ في علامة تبويب أخرى. حدده مجددًا.",
            ),
            duplicate: t("This name is already used.", "هذا الاسم مستخدم بالفعل."),
          }[result.error],
        });
      localStorage.setItem(key, JSON.stringify(result.presets));
      window.dispatchEvent(new Event(changeEvent));
      if (mode === "save") {
        select(result.presets.at(-1)?.name ?? "");
        setName("");
      } else if ("selected" in result) select(result.selected);
      confirmDelete("");
      setChange(null);
      setChangeName("");
      setFeedback({
        label:
          mode === "save"
            ? t("Layout saved in this browser.", "تم حفظ التخطيط في هذا المتصفح.")
            : mode === "rename"
              ? t("Layout renamed.", "تمت إعادة تسمية التخطيط.")
              : mode === "duplicate"
                ? t("Layout duplicated.", "تم نسخ التخطيط.")
                : t("Named layout deleted.", "تم حذف التخطيط المسمى."),
      });
    } catch {
      setFeedback({ label: failed, error: true });
    }
  }
  return (
    <fieldset className="mt-2 max-w-64 space-y-2 border-y border-border py-2">
      <legend className="text-sm font-medium">{t("Named browser layouts", "تخطيطات المتصفح المسماة")}</legend>
      <p className="text-xs text-muted">
        {t(
          "Save up to five widget layouts here. Account sync and the default layout are separate.",
          "احفظ حتى خمسة تخطيطات للعناصر هنا. مزامنة الحساب والتخطيط الافتراضي منفصلان.",
        )}
      </p>
      {!presets ? (
        <p role="alert" className="text-xs text-danger">
          {failed}
        </p>
      ) : null}
      {presets?.length ? (
        <>
          <label className="sr-only" htmlFor={selectId}>
            {t("Choose a layout", "اختر تخطيطاً")}
          </label>
          <select
            id={selectId}
            className="h-9 w-full rounded-md border border-border bg-surface px-2 text-sm"
            value={selected?.name ?? ""}
            onChange={(event) => {
              select(event.target.value);
              confirmDelete("");
              setChange(null);
              setChangeName("");
              setFeedback(undefined);
            }}
          >
            <option value="">{t("Choose a layout", "اختر تخطيطاً")}</option>
            {presets.map((row) => (
              <option key={row.name} value={row.name}>
                {row.name}
              </option>
            ))}
          </select>
          <div className="flex flex-wrap gap-1">
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={!selected}
              onClick={() => {
                if (!selected) return;
                apply(selected.layout);
                confirmDelete("");
                setFeedback({
                  label: t(
                    "Layout previewed. Apply changes to keep it.",
                    "تمت معاينة التخطيط. طبّق التغييرات للاحتفاظ به.",
                  ),
                });
              }}
            >
              {t("Apply", "تطبيق")}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              disabled={!selected}
              onClick={() => {
                if (selected) {
                  setChange({ operation: "delete", expected: selected });
                  confirmDelete(selected.name);
                }
              }}
            >
              {t("Delete", "حذف")}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              disabled={!selected}
              onClick={() => {
                if (selected) {
                  confirmDelete("");
                  setChange({ operation: "rename", expected: selected });
                  setChangeName(selected.name);
                  setFeedback(undefined);
                }
              }}
            >
              {t("Rename", "إعادة تسمية")}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              disabled={!selected || presets.length >= dashboardPresetLimit}
              onClick={() => {
                if (selected) {
                  confirmDelete("");
                  setChange({ operation: "duplicate", expected: selected });
                  setChangeName("");
                  setFeedback(undefined);
                }
              }}
            >
              {t("Duplicate", "نسخ")}
            </Button>
          </div>
          {change && change.operation !== "delete" ? (
            <form
              className="space-y-1"
              onSubmit={(event) => {
                event.preventDefault();
                write(change.operation);
              }}
            >
              <label htmlFor={changeInputId} className="text-xs">
                {change.operation === "rename" ? t("New name", "الاسم الجديد") : t("Copy name", "اسم النسخة")}
              </label>
              <Input
                id={changeInputId}
                dir="auto"
                required
                maxLength={40}
                value={changeName}
                onChange={(e) => setChangeName(e.target.value)}
              />
              <Button size="sm" type="submit">
                {change.operation === "rename"
                  ? t("Rename layout", "إعادة تسمية التخطيط")
                  : t("Duplicate layout", "نسخ التخطيط")}
              </Button>
              <Button size="sm" type="button" variant="ghost" onClick={() => setChange(null)}>
                {t("Cancel", "إلغاء")}
              </Button>
            </form>
          ) : null}
          {deleting && deleting === selected?.name ? (
            <div className="space-y-1">
              <p className="text-xs">
                {t(
                  "Delete this saved layout? Your current dashboard stays as it is.",
                  "هل تريد حذف هذا التخطيط المحفوظ؟ تبقى لوحة معلوماتك الحالية كما هي.",
                )}
              </p>
              <Button type="button" size="sm" variant="danger" onClick={() => write("delete")}>
                {t("Delete layout", "حذف التخطيط")}
              </Button>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => {
                  confirmDelete("");
                  setChange(null);
                }}
              >
                {t("Cancel", "إلغاء")}
              </Button>
            </div>
          ) : null}
        </>
      ) : null}
      {presets && presets.length < dashboardPresetLimit ? (
        <form
          className="space-y-1"
          onSubmit={(event) => {
            event.preventDefault();
            write("save");
          }}
        >
          <label htmlFor={inputId} className="text-xs">
            {t("New layout name", "اسم التخطيط الجديد")}
          </label>
          <Input
            id={inputId}
            dir="auto"
            value={name}
            maxLength={40}
            required
            onChange={(event) => {
              setName(event.target.value);
              setFeedback(undefined);
            }}
          />
          <Button type="submit" size="sm" variant="secondary">
            {t("Save current layout", "حفظ التخطيط الحالي")}
          </Button>
        </form>
      ) : null}
      {feedback ? (
        <p
          role={feedback.error ? "alert" : "status"}
          className={feedback.error ? "text-xs text-danger" : "text-xs text-muted"}
        >
          {feedback.label}
        </p>
      ) : null}
    </fieldset>
  );
}
