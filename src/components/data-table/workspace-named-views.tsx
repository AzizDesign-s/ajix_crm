"use client";

import { useLocale } from "next-intl";
import { useId, useState, useSyncExternalStore } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Modal } from "@/components/ui/overlay";
import type { WorkspaceListEntity, WorkspaceListView } from "./workspace-list-view-model";
import {
  changeNamedWorkspaceViews,
  namedViewLimit,
  namedWorkspaceViewsKey,
  readNamedWorkspaceViews,
  type NamedWorkspaceView,
} from "./workspace-named-views-model";

const changeEvent = "ajix:workspace-named-view-change";
const serverSnapshot = () => null;
function subscribe(listener: () => void) {
  window.addEventListener("storage", listener);
  window.addEventListener(changeEvent, listener);
  return () => {
    window.removeEventListener("storage", listener);
    window.removeEventListener(changeEvent, listener);
  };
}

type Editor = { kind: "new" } | { kind: "duplicate" | "rename" | "delete"; row: NamedWorkspaceView };
export function WorkspaceNamedViews({
  entity,
  scope,
  current,
  onApply,
  onClose,
}: {
  entity: WorkspaceListEntity;
  scope: string;
  current: WorkspaceListView;
  onApply: (view: WorkspaceListView) => void;
  onClose: () => void;
}) {
  const ar = useLocale() === "ar";
  const t = (en: string, arabic: string) => (ar ? arabic : en);
  const storageKey = namedWorkspaceViewsKey(scope);
  const id = useId();
  const raw = useSyncExternalStore(
    subscribe,
    () => {
      try {
        return localStorage.getItem(storageKey);
      } catch {
        return "";
      }
    },
    serverSnapshot,
  );
  const rows = readNamedWorkspaceViews(entity, raw);
  const [editor, setEditor] = useState<Editor>();
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const unavailable = t(
    "Browser presets are unavailable. Existing saved data was not changed.",
    "الإعدادات المحفوظة في هذا المتصفح غير متاحة. لم تتغير البيانات المحفوظة.",
  );
  const blocked = !rows || rows.length >= namedViewLimit;

  function edit(value?: Editor) {
    setEditor(value);
    setName(value?.kind === "rename" ? value.row.name : "");
    setError("");
  }

  function save() {
    if (!editor) return;
    try {
      const latest = readNamedWorkspaceViews(entity, localStorage.getItem(storageKey));
      if (!latest) return setError(unavailable);
      const source = editor.kind === "duplicate" ? latest.find((row) => row.id === editor.row.id) : undefined;
      if (editor.kind === "duplicate" && !source) return setError(unavailable);
      const patch =
        editor.kind === "delete"
          ? ({ kind: "remove", id: editor.row.id } as const)
          : editor.kind === "rename"
            ? ({ kind: "rename", id: editor.row.id, name } as const)
            : ({ kind: "save", id: crypto.randomUUID(), name, view: source?.view ?? current } as const);
      const result = changeNamedWorkspaceViews(entity, latest, patch);
      if (!result.rows) {
        return setError(
          {
            name: t(
              "Use a name of up to 40 characters starting with a letter.",
              "استخدم اسماً يبدأ بحرف ولا يتجاوز 40 حرفاً.",
            ),
            duplicate: t("A preset already uses that name.", "يوجد عرض محفوظ بهذا الاسم."),
            limit: t("Remove one preset before adding another.", "احذف عرضاً محفوظاً قبل إضافة عرض آخر."),
            unavailable,
          }[result.error],
        );
      }
      localStorage.setItem(storageKey, JSON.stringify(result.rows));
      window.dispatchEvent(new Event(changeEvent));
      edit();
    } catch {
      setError(unavailable);
    }
  }

  return (
    <Modal
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={t("Named browser views", "عروض المتصفح المسماة")}
      description={t(
        "Save up to five personal views in this browser. Only supported filters and sorting are saved. Search text, customer selections, the original browser view and your account view are not changed.",
        "احفظ حتى خمسة عروض شخصية في هذا المتصفح. يتم حفظ عوامل التصفية المدعومة والترتيب فقط. لا يتغير نص البحث أو اختيارات العملاء أو عرض المتصفح الأصلي أو عرض حسابك.",
      )}
    >
      <div className="space-y-3">
        {!rows ? (
          <p role="alert" className="text-sm text-muted">
            {unavailable}
          </p>
        ) : null}
        {rows?.length ? (
          <ul className="max-h-64 space-y-2 overflow-y-auto">
            {rows.map((row) => (
              <li
                key={row.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border p-2"
              >
                <span dir="auto" className="min-w-0 text-sm font-medium [overflow-wrap:anywhere]">
                  {row.name}
                </span>
                <div className="flex flex-wrap gap-1">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      onApply(row.view);
                      onClose();
                    }}
                  >
                    {t("Apply", "تطبيق")}
                  </Button>
                  <Button type="button" size="sm" variant="ghost" onClick={() => edit({ kind: "rename", row })}>
                    {t("Rename", "إعادة تسمية")}
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    disabled={blocked}
                    onClick={() => edit({ kind: "duplicate", row })}
                  >
                    {t("Duplicate", "تكرار")}
                  </Button>
                  <Button type="button" size="sm" variant="ghost" onClick={() => edit({ kind: "delete", row })}>
                    {t("Delete", "حذف")}
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        ) : rows ? (
          <p className="text-sm text-muted">{t("No named views yet.", "لا توجد عروض مسماة بعد.")}</p>
        ) : null}
        {editor ? (
          <form
            className="space-y-2 rounded-md border border-border p-3"
            onSubmit={(event) => {
              event.preventDefault();
              save();
            }}
          >
            {editor.kind === "delete" ? (
              <p className="text-sm">
                {t("Delete this named view?", "هل تريد حذف هذا العرض المسمى؟")} <bdi>{editor.row.name}</bdi>
              </p>
            ) : (
              <>
                <label htmlFor={id} className="text-sm font-medium">
                  {t("View name", "اسم العرض")}
                </label>
                <Input
                  id={id}
                  dir="auto"
                  value={name}
                  maxLength={40}
                  required
                  aria-invalid={Boolean(error)}
                  onChange={(event) => {
                    setName(event.target.value);
                    setError("");
                  }}
                />
              </>
            )}
            {error ? (
              <p role="alert" className="text-sm text-danger">
                {error}
              </p>
            ) : null}
            <div className="flex flex-wrap gap-2">
              <Button type="button" size="sm" variant="outline" onClick={() => edit()}>
                {t("Cancel", "إلغاء")}
              </Button>
              <Button type="submit" size="sm" variant={editor.kind === "delete" ? "danger" : "primary"}>
                {editor.kind === "delete" ? t("Delete view", "حذف العرض") : t("Save view", "حفظ العرض")}
              </Button>
            </div>
          </form>
        ) : (
          <Button type="button" variant="outline" size="sm" disabled={blocked} onClick={() => edit({ kind: "new" })}>
            {t("Save current view as…", "حفظ العرض الحالي باسم…")}
          </Button>
        )}
      </div>
    </Modal>
  );
}
