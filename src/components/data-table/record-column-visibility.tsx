"use client";

import { ArrowDown, ArrowUp, Columns3, PanelLeft, PanelRight, PinOff } from "lucide-react";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { useState, useSyncExternalStore, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Popover } from "@/components/ui/overlay";
import { SortablePreferenceList, SortablePreferenceRow } from "@/components/ui/sortable-preference-list";
import {
  arrangeRecordColumns,
  decodeRecordLayout,
  defaultRecordLayout,
  effectiveRecordLayout,
  moveRecordColumn,
  optionalColumnIds,
  recordDensities,
  type RecordColumnLayout,
  type VisibilityColumn,
} from "./record-column-visibility-model";

import { WorkspaceTableDefaultControls, type WorkspaceTableDefaults } from "./workspace-table-default-controls";
import { WorkspaceRoleDefaultControls } from "./workspace-role-default-controls";
import type { SavedColumns } from "./workspace-list-view-model";
import { syncWorkspaceTable } from "./workspace-table-preference-action";

const changeEvent = "ajix-record-table-columns";
const memory = new Map<string, string>();

function subscribe(change: () => void) {
  window.addEventListener("storage", change);
  window.addEventListener(changeEvent, change);
  return () => {
    window.removeEventListener("storage", change);
    window.removeEventListener(changeEvent, change);
  };
}

function read(key: string | undefined) {
  if (!key) return "";
  const session = memory.get(key);
  if (session !== undefined) return session;
  try {
    return localStorage.getItem(key) ?? "";
  } catch {
    return "";
  }
}
const serverSnapshot = () => "";

/** The column layout chosen in this browser, or an empty string when a shared default applies. */
export function useStoredRecordLayout(scope: string) {
  return useSyncExternalStore(subscribe, () => read(scope), serverSnapshot);
}

/** Applies the columns of a saved view and keeps pinning, wrapping and sticky headings as they are. */
export function applyStoredColumns(scope: string, columns: SavedColumns) {
  let current: Record<string, unknown> = {};
  try {
    const parsed: unknown = JSON.parse(read(scope));
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) current = parsed as Record<string, unknown>;
  } catch {
    // Nothing was stored in this browser yet.
  }
  store(scope, JSON.stringify({ ...current, ...columns }));
}

function store(scope: string, serialized: string) {
  try {
    localStorage.setItem(scope, serialized);
    memory.delete(scope);
  } catch {
    memory.set(scope, serialized);
  }
  window.dispatchEvent(new Event(changeEvent));
}

export function useRecordColumnVisibility<T extends VisibilityColumn>(
  scope: string | undefined,
  columns: readonly T[],
  defaults?: WorkspaceTableDefaults,
) {
  const raw = useSyncExternalStore(subscribe, () => read(scope), serverSnapshot);
  const allowed = optionalColumnIds(columns);
  const { layout, source } = effectiveRecordLayout(raw, allowed, defaults);
  const ordered = arrangeRecordColumns(columns, allowed, layout.order);
  const hidden = new Set(layout.hidden);
  const save = (next: RecordColumnLayout) => {
    if (!scope) return;
    store(scope, JSON.stringify(decodeRecordLayout(JSON.stringify(next), allowed)));
  };
  function resetBrowser() {
    if (!scope) return;
    try {
      localStorage.removeItem(scope);
      memory.delete(scope);
    } catch {
      memory.set(scope, "");
    }
    window.dispatchEvent(new Event(changeEvent));
  }
  return { allowed, hidden, layout, ordered, save, resetBrowser, source };
}

export function RecordColumnVisibility({
  scope,
  ordered,
  allowed,
  hidden,
  layout,
  save,
  resetBrowser,
  source,
  workspaceDefaults,
  restoreWidths,
  hasCustomWidths,
  fitWidths,
}: {
  scope: string;
  ordered: readonly { key: string; label: string }[];
  allowed: ReadonlySet<string>;
  hidden: ReadonlySet<string>;
  layout: RecordColumnLayout;
  save: (next: RecordColumnLayout) => void;
  resetBrowser: () => void;
  source: "browser" | "account" | "role" | "workspace" | "built-in";
  workspaceDefaults?: WorkspaceTableDefaults;
  hasCustomWidths?: boolean;
  /** Sizes every column to its content. Missing while no table is on screen. */
  fitWidths?: () => void;
  restoreWidths?: () => "browser" | "session" | "unscoped";
}) {
  const t = useTranslations("common");
  const ar = useLocale() === "ar";
  const roleText = useTranslations("leadRoleTableDefault");
  const layoutText = useTranslations("workspaceRecordLayout");
  const router = useRouter();
  const [announcement, setAnnouncement] = useState("");
  const [widthNotice, setWidthNotice] = useState<"browser" | "session" | "unscoped">();
  const [pending, startTransition] = useTransition();
  const [syncStatus, setSyncStatus] = useState<
    "tableCloudSaved" | "tableCloudLoaded" | "tableCloudCleared" | "tableCloudNone" | "tableCloudError"
  >();
  function sync(op: "save" | "read" | "clear") {
    startTransition(async () => {
      try {
        const { order, hidden, density } = layout;
        const result = await syncWorkspaceTable(scope, op, op === "save" ? { order, hidden, density } : undefined);
        if (!result.ok) return setSyncStatus("tableCloudError");
        if (op === "save" || op === "clear") {
          if (workspaceDefaults) router.refresh();
          return setSyncStatus(op === "save" ? "tableCloudSaved" : "tableCloudCleared");
        }
        if (!result.layout) return setSyncStatus("tableCloudNone");
        save({
          ...result.layout,
          pinnedEnd: layout.pinnedEnd,
          pinnedStart: layout.pinnedStart,
          wrapText: layout.wrapText,
          stickyHeader: layout.stickyHeader,
          frozenName: layout.frozenName,
          frozenActions: layout.frozenActions,
        });
        setSyncStatus("tableCloudLoaded");
      } catch {
        setSyncStatus("tableCloudError");
      }
    });
  }
  const label = t("tableColumns");
  const order = ordered.filter(({ key }) => allowed.has(key)).map(({ key }) => key);
  return (
    <Popover
      align="end"
      label={label}
      className={
        workspaceDefaults
          ? "max-h-[min(75dvh,var(--radix-popover-content-available-height))] overflow-y-auto"
          : undefined
      }
      trigger={
        <Button variant="outline" size="sm">
          <Columns3 aria-hidden />
          <span className="max-md:sr-only">{label}</span>
        </Button>
      }
    >
      {workspaceDefaults ? (
        <p className="mb-2 max-w-64 text-xs text-muted">
          {ar
            ? {
                browser: "التخطيط الحالي: هذا المتصفح",
                account: "التخطيط الحالي: الحساب الشخصي",
                role: roleText("source"),
                workspace: "التخطيط الحالي: افتراضي مساحة العمل",
                "built-in": "التخطيط الحالي: الافتراضي المدمج",
              }[source]
            : {
                browser: "Current layout: this browser",
                account: "Current layout: personal account",
                role: roleText("source"),
                workspace: "Current layout: workspace default",
                "built-in": "Current layout: built-in default",
              }[source]}
        </p>
      ) : null}
      <fieldset className="max-h-72 space-y-1 overflow-auto">
        <legend className="mb-2 text-sm font-medium">{label}</legend>
        <SortablePreferenceList
          items={order}
          labels={new Map(ordered.map(({ key, label }) => [key, label]))}
          onOrder={(next) => save({ ...layout, order: next })}
        >
          {ordered.map(({ key, label }) => (
            <SortablePreferenceRow key={key} id={key} label={label} disabled={!allowed.has(key)}>
              <label className="flex items-center gap-2 rounded px-1 py-1.5 text-sm">
                <input
                  type="checkbox"
                  checked={!hidden.has(key)}
                  disabled={!allowed.has(key)}
                  onChange={(event) => {
                    const next = new Set(hidden);
                    if (event.target.checked) next.delete(key);
                    else next.add(key);
                    save({ ...layout, hidden: [...next] });
                  }}
                />
                {label}
              </label>
              {allowed.has(key) ? (
                <div className="flex">
                  {(["start", "end"] as const).map((edge) => {
                    const pinned = edge === "start" ? layout.pinnedStart === key : layout.pinnedEnd === key;
                    const Icon = edge === "start" ? PanelLeft : PanelRight;
                    const pinLabel = t(
                      pinned ? "tableUnpinColumn" : edge === "start" ? "tablePinColumnStart" : "tablePinColumn",
                      { column: label },
                    );
                    return (
                      <Button
                        key={edge}
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        disabled={hidden.has(key)}
                        aria-pressed={pinned}
                        aria-label={pinLabel}
                        title={pinLabel}
                        onClick={() =>
                          save({
                            ...layout,
                            pinnedStart: edge === "start" && !pinned ? key : undefined,
                            frozenName: edge === "start" && !pinned ? undefined : layout.frozenName,
                            pinnedEnd: edge === "end" && !pinned ? key : undefined,
                          })
                        }
                      >
                        {pinned ? <PinOff aria-hidden /> : <Icon className="rtl:rotate-180" aria-hidden />}
                      </Button>
                    );
                  })}
                  {([-1, 1] as const).map((offset) => {
                    const disabled = offset === -1 ? order[0] === key : order.at(-1) === key;
                    const Icon = offset === -1 ? ArrowUp : ArrowDown;
                    return (
                      <Button
                        key={offset}
                        variant="ghost"
                        size="icon-sm"
                        aria-disabled={disabled}
                        aria-label={t(offset === -1 ? "tableMoveUp" : "tableMoveDown", { column: label })}
                        onClick={(event) => {
                          if (disabled) return;
                          const button = event.currentTarget;
                          const next = moveRecordColumn(order, key, offset);
                          save({ ...layout, order: next });
                          setAnnouncement(t("tableColumnMoved", { column: label, position: next.indexOf(key) + 1 }));
                          requestAnimationFrame(() => button.focus({ preventScroll: true }));
                        }}
                      >
                        <Icon aria-hidden />
                      </Button>
                    );
                  })}
                </div>
              ) : null}
            </SortablePreferenceRow>
          ))}
        </SortablePreferenceList>
      </fieldset>
      <p className="mt-2 max-w-64 text-xs text-muted">{t("tablePinHelp")}</p>
      <p className="sr-only" aria-live="polite">
        {announcement}
      </p>
      <label className="mt-2 grid gap-1 border-t border-border pt-2 text-sm">
        {t("tableDensity")}
        <select
          value={layout.density}
          className="rounded border border-field bg-surface px-2 py-1"
          onChange={(event) => {
            const density = recordDensities.find((density) => density === event.target.value);
            if (density) save({ ...layout, density });
          }}
        >
          {recordDensities.map((density) => (
            <option key={density} value={density}>
              {t(`tableDensity_${density}`)}
            </option>
          ))}
        </select>
      </label>
      <label className="mt-2 flex min-h-9 items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={layout.wrapText === true}
          onChange={(event) => save({ ...layout, wrapText: event.target.checked ? true : undefined })}
          className="size-4 shrink-0 accent-primary"
        />
        {ar ? "التفاف النص الطويل" : "Wrap long text"}
      </label>
      <p className="max-w-64 text-xs text-muted">
        {ar ? "يُطبّق في هذا المتصفح فقط، بما في ذلك بطاقات الهاتف." : "This browser only, including mobile cards."}
      </p>
      <div className="mt-2 hidden border-t border-border pt-2 md:block">
        {(["frozenName", "frozenActions"] as const).map((option) => (
          <label key={option} className="flex min-h-9 items-center gap-2 text-sm">
            <input
              type="checkbox"
              className="size-4 shrink-0 accent-primary"
              checked={layout[option] === true}
              onChange={(event) =>
                save({
                  ...layout,
                  [option]: event.target.checked ? true : undefined,
                  ...(option === "frozenName" && event.target.checked ? { pinnedStart: undefined } : {}),
                })
              }
            />
            {layoutText(option)}
          </label>
        ))}
        <label className="flex min-h-9 items-center gap-2 text-sm">
          <input
            type="checkbox"
            className="size-4 shrink-0 accent-primary"
            checked={layout.stickyHeader === true}
            onChange={(event) => save({ ...layout, stickyHeader: event.target.checked ? true : undefined })}
          />
          {ar ? "تثبيت رؤوس الأعمدة" : "Keep column headings visible"}
        </label>
        <p className="max-w-64 text-xs text-muted">
          {ar ? "يُمرّر الجدول داخل مساحة محددة، في هذا المتصفح فقط." : "Scroll inside the table. This browser only."}
        </p>
      </div>
      <Button
        variant="ghost"
        size="sm"
        className="mt-2"
        onClick={() => {
          if (workspaceDefaults) resetBrowser();
          else save(defaultRecordLayout);
          setAnnouncement("");
        }}
      >
        {workspaceDefaults ? (ar ? "إعادة تعيين تخطيط المتصفح" : "Reset browser layout") : t("reset")}
      </Button>
      {restoreWidths ? (
        <div className="mt-2 hidden border-t border-border pt-2 md:block">
          {fitWidths ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="mb-2"
              onClick={() => {
                setWidthNotice(undefined);
                fitWidths();
              }}
            >
              {layoutText("fit")}
            </Button>
          ) : null}
          <Button
            type="button"
            variant="outline"
            size="sm"
            aria-disabled={!hasCustomWidths}
            onClick={() => {
              if (hasCustomWidths) setWidthNotice(restoreWidths());
            }}
          >
            {ar ? "استعادة عروض الأعمدة الافتراضية" : "Restore default column widths"}
          </Button>
          <p className="mt-1 text-xs text-muted">
            {ar
              ? "في هذا المتصفح فقط. لا يغير بقية التخطيط."
              : "This browser only. Other layout settings stay as they are."}
          </p>
          {!hasCustomWidths && (widthNotice === "browser" || widthNotice === "session") ? (
            <p role="status" className="mt-1 text-xs">
              {widthNotice === "browser"
                ? ar
                  ? "تمت استعادة العروض الافتراضية."
                  : "Default widths restored."
                : ar
                  ? "تمت الاستعادة لهذه الجلسة فقط؛ تعذر التخزين في المتصفح."
                  : "Restored for this session only; browser storage was unavailable."}
            </p>
          ) : null}
        </div>
      ) : null}
      <div className="mt-2 space-y-2 border-t border-border pt-2">
        <p className="max-w-64 text-xs text-muted">{t("tableCloudHelp")}</p>
        <div className="flex max-w-64 flex-wrap gap-1">
          <Button variant="outline" size="sm" disabled={pending} onClick={() => sync("save")}>
            {t("tableCloudSave")}
          </Button>
          <Button variant="outline" size="sm" disabled={pending} onClick={() => sync("read")}>
            {t("tableCloudLoad")}
          </Button>
          <Button variant="ghost" size="sm" disabled={pending} onClick={() => sync("clear")}>
            {t("tableCloudClear")}
          </Button>
        </div>
        {syncStatus ? (
          <p role="status" className="text-xs">
            {t(syncStatus)}
          </p>
        ) : null}
      </div>
      {workspaceDefaults ? (
        <>
          <WorkspaceTableDefaultControls key={scope} scope={scope} defaults={workspaceDefaults} layout={layout} />
          <WorkspaceRoleDefaultControls
            key={scope + "-role"}
            scope={scope}
            defaults={workspaceDefaults}
            layout={layout}
          />
        </>
      ) : null}
    </Popover>
  );
}
