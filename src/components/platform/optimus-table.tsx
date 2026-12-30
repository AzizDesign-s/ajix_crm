"use client";

import {
  ArrowDown,
  ArrowDownUp,
  ArrowUp,
  ChevronLeft,
  ChevronRight,
  Columns3,
  GripVertical,
  MoveHorizontal,
  FileSpreadsheet,
  FileText,
  LayoutGrid,
  List,
  Download,
  Ellipsis,
  RefreshCw,
  Pin,
  RotateCcw,
  SlidersHorizontal,
} from "lucide-react";
import { useLocale } from "next-intl";
import { useRouter, useSearchParams } from "next/navigation";
import { toast } from "sonner";
import { useEffect, useId, useRef, useState, useSyncExternalStore, useTransition, type ReactNode } from "react";
import {
  measureRecordColumn,
  RecordResizeHandle,
  useRecordColumnWidths,
} from "@/components/data-table/record-column-widths";
import { minRecordWidth } from "@/components/data-table/record-column-widths-model";
import { recordCardView, recordLayoutQuery } from "@/components/data-table/record-layout-model";
import { tableSortLabel, tableSortState } from "@/components/data-table/sort-accessibility";
import { Button } from "@/components/ui/button";
import { Segment, SegmentedGroup } from "@/components/ui/segmented";
import { DropdownMenu, Popover } from "@/components/ui/overlay";
import { cn } from "@/lib/utils";
import { Link } from "@/i18n/navigation";
import { reorderOptimusColumns, resolveOptimusColumns } from "./optimus-table-model";
import { syncOptimusTable } from "./optimus-table-sync-action";
import { preferredTableLayout, type OptimusSyncTable } from "./optimus-table-sync-model";
import styles from "./optimus-table.module.css";

const mobileActionsQuery = "(max-width: 639px)";
const subscribeMobileActions = (notify: () => void) => {
  const query = window.matchMedia(mobileActionsQuery);
  query.addEventListener("change", notify);
  return () => query.removeEventListener("change", notify);
};
const readMobileActions = () => window.matchMedia(mobileActionsQuery).matches;
const serverMobileActions = () => false;

type Column = {
  /** The cell is already one menu button, so phones show it as it is. */
  menu?: boolean;
  key: string;
  label: string;
  className?: string;
  required?: boolean;
  heading?: ReactNode;
  sort?: { href: string; direction?: "asc" | "desc" };
};
type Row = { key: string; cells: Record<string, ReactNode> };
type Labels = { columns: string; reset: string; empty: string };
type Preferences = { order: string[]; hidden: string[]; pinned?: string | null };
const eventName = "ajix-optimus-table-columns";
const isAction = (key: string) => key === "actions" || key === "action";
const memory = new Map<string, string>();

function subscribe(onChange: () => void) {
  window.addEventListener("storage", onChange);
  window.addEventListener(eventName, onChange);
  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener(eventName, onChange);
  };
}

function readPreferences(key: string) {
  try {
    return localStorage.getItem(key) ?? "";
  } catch {
    return memory.get(key) ?? "";
  }
}

function writePreferences(key: string, preferences: Preferences) {
  const data = JSON.stringify(preferences);
  memory.set(key, data);
  try {
    localStorage.setItem(key, data);
  } catch {
    // Keep working in the current session when storage is unavailable.
  }
  window.dispatchEvent(new Event(eventName));
}

export function OptimusTable({
  id,
  columns,
  rows,
  labels,
  toolbar,
  footer,
  emptyState,
  sync,
  allowExport = false,
  adjustable = false,
  allowCards = false,
  csv,
  csvLink,
}: {
  id: string;
  columns: Column[];
  rows: Row[];
  labels: Labels;
  toolbar?: ReactNode;
  footer?: ReactNode;
  emptyState?: ReactNode;
  allowExport?: boolean;
  /** Resizable columns, and row actions that stay in view while the table scrolls sideways. */
  adjustable?: boolean;
  /** Offers the same rows as cards. The choice stays in the address. */
  allowCards?: boolean;
  csv?: { label: string; filename: string; rows: (string | number | null)[][] };
  csvLink?: { label: string; href: string };
  sync?: { table: OptimusSyncTable; account: string };
}) {
  const rtl = useLocale() === "ar";
  const router = useRouter();
  const [refreshing, startRefresh] = useTransition();
  const [exporting, setExporting] = useState(false);
  const legacyKey = "ajix-table-columns:v1:" + id;
  const key = sync ? "ajix-table-columns:v2:" + sync.table + ":" + sync.account : legacyKey;
  const table = sync?.table;
  const [syncResult, setSyncResult] = useState<{ key: string; result: Awaited<ReturnType<typeof syncOptimusTable>> }>();
  const cloud = syncResult?.key === key ? syncResult.result : undefined;
  const [syncNotice, setSyncNotice] = useState("");
  const [syncPending, beginSync] = useTransition();
  useEffect(() => {
    if (!table) return;
    let active = true;
    void syncOptimusTable(table).then(
      (result) => {
        if (active) setSyncResult({ key, result });
      },
      () => {
        if (active) setSyncResult({ key, result: { state: "error" } });
      },
    );
    return () => {
      active = false;
    };
  }, [table, key]);

  const browser = useSyncExternalStore(
    subscribe,
    () => readPreferences(key),
    () => "",
  );
  const legacy = useSyncExternalStore(
    subscribe,
    () => (sync ? readPreferences(legacyKey) : ""),
    () => "",
  );
  const raw = preferredTableLayout(browser, legacy, cloud?.state === "ready" ? cloud.data : undefined);
  const { order, hidden, all, pinned } = resolveOptimusColumns(columns, raw);
  const syncCopy = rtl
    ? {
        save: "مزامنة الأعمدة",
        hint: "تبقى تغييرات الأعمدة في هذا المتصفح حتى تختار مزامنتها.",
        local: "مزامنة الأعمدة غير مهيأة؛ التغييرات محلية.",
        saved: "تمت مزامنة الأعمدة.",
        error: "تعذّرت مزامنة الأعمدة؛ إعدادات هذا المتصفح محفوظة.",
        conflict: "تغيّرت الأعمدة على جهاز آخر. راجع عرضك قبل المزامنة مجددًا.",
      }
    : {
        save: "Sync columns across devices",
        hint: "Column changes stay on this browser until you sync them.",
        local: "Column sync is not configured; changes stay on this browser.",
        saved: "Columns synced.",
        error: "Couldn't sync columns; browser changes are unchanged.",
        conflict: "Columns changed on another device. Review your layout before syncing again.",
      };
  const displayed = pinned ? [pinned, ...order.filter((name) => name !== pinned)] : order;
  const visible = displayed.filter((name) => !hidden.has(name)).map((name) => all.get(name)!);
  const mobile = useSyncExternalStore(subscribeMobileActions, readMobileActions, serverMobileActions);
  const mobileActionKey = mobile ? visible.find((c) => c.key === "actions" || c.key === "action")?.key : undefined;
  const tableColumns = mobileActionKey
    ? [...visible.filter((c) => c.key !== mobileActionKey), ...visible.filter((c) => c.key === mobileActionKey)]
    : visible;
  const cellClass = (column: Column) =>
    column.key === mobileActionKey
      ? styles.mobileActions
      : cn(
          column.className,
          column.key === pinned && styles.pinned,
          adjustable && isAction(column.key) && column === tableColumns.at(-1) && styles.stickyActions,
        );
  const query = new URLSearchParams(useSearchParams().toString());
  // A wide table is hard to read on a phone, so cards come first there until the reader picks the list.
  const cards = recordCardView(allowCards, query) || (allowCards && mobile && !query.has("layout"));
  const openLayout = (next: boolean) => {
    const target = new URLSearchParams(recordLayoutQuery(query, next));
    if (!next && mobile) target.set("layout", "list");
    const search = target.toString();
    router.push(window.location.pathname + (search ? "?" + search : ""));
  };
  const {
    widths,
    save: saveWidth,
    saveAll: saveWidths,
    restore: restoreWidths,
  } = useRecordColumnWidths(
    adjustable ? "optimus:" + id : undefined,
    new Set(columns.filter((column) => !isAction(column.key)).map((column) => column.key)),
  );
  const resized = tableColumns.some((column) => widths.has(column.key));
  const floor = tableColumns.reduce((sum, column) => sum + (widths.get(column.key) ?? minRecordWidth), 0);
  const fitWidths = () => {
    const headings = Array.from(viewport.current?.querySelectorAll<HTMLTableCellElement>("th[data-column]") ?? []);
    saveWidths(
      headings.flatMap((heading) => {
        const width = measureRecordColumn(heading);
        return width === null ? [] : [[heading.dataset.column ?? "", width] as const];
      }),
    );
  };
  const dragging = useRef<{ source: string; pointer: number; y: number } | null>(null);
  const reorderHelpId = useId();
  const [dragSource, setDragSource] = useState<string | null>(null);
  const [dropTarget, setDropTarget] = useState<string | null>(null);
  const [announcement, setAnnouncement] = useState("");
  const viewport = useRef<HTMLDivElement>(null);
  const [scroll, setScroll] = useState({ width: 0, offset: 0 });
  const shownKey = visible.map((column) => column.key).join("|");
  useEffect(() => {
    const element = viewport.current;
    if (!element) return;
    const measure = () => {
      const width = Math.max(0, element.scrollWidth - element.clientWidth);
      const offset = Math.abs(element.scrollLeft);
      setScroll((previous) => (previous.width === width && previous.offset === offset ? previous : { width, offset }));
    };
    const frame = requestAnimationFrame(measure);
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    if (element.firstElementChild) observer.observe(element.firstElementChild);
    element.addEventListener("scroll", measure, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      element.removeEventListener("scroll", measure);
    };
  }, [shownKey]);
  const scrollBy = (direction: number) => {
    const element = viewport.current;
    if (!element) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    element.scrollBy({
      left: direction * (rtl ? -1 : 1) * Math.max(160, element.clientWidth * 0.7),
      behavior: reduced ? "instant" : "smooth",
    });
  };
  const rowAt = (handle: HTMLElement, x: number, y: number) => {
    const row = document.elementFromPoint(x, y)?.closest<HTMLElement>("[data-column-key]");
    return row && handle.closest("ul")?.contains(row) ? (row.dataset.columnKey ?? null) : null;
  };
  const clearDrag = () => {
    dragging.current = null;
    setDragSource(null);
    setDropTarget(null);
  };
  const move = (source: string, target: string) => {
    const result = reorderOptimusColumns(order, source, target);
    if (!result) return;
    writePreferences(key, { order: result, hidden: [...hidden], pinned });
    const name = all.get(source)?.label ?? source;
    setAnnouncement(
      rtl
        ? name + ": الموضع " + (result.indexOf(source) + 1)
        : name + " moved to position " + (result.indexOf(source) + 1),
    );
  };

  const exportsCopy = rtl
    ? {
        menu: "خيارات الجدول",
        export: "تصدير",
        exportMenu: "تصدير وخيارات الجدول",
        pdf: "تنزيل PDF لهذه الصفحة",
        excel: "تنزيل Excel لهذه الصفحة",
        refresh: "تحديث البيانات",
        failure: "تعذّر تنزيل الملف.",
      }
    : {
        menu: "Table options",
        export: "Export",
        exportMenu: "Export and table options",
        pdf: "Download current page as PDF",
        excel: "Download current page as Excel",
        refresh: "Refresh data",
        failure: "The file could not be downloaded.",
      };
  const downloadCsv = async () => {
    if (!csv || !rows.length || exporting) return;
    setExporting(true);
    try {
      const { downloadListCsv } = await import("./optimus-list-download");
      downloadListCsv(csv.filename, csv.rows);
    } catch {
      toast.error(exportsCopy.failure);
    } finally {
      setExporting(false);
    }
  };
  const download = async (format: "pdf" | "xlsx") => {
    const table = viewport.current?.querySelector("table");
    if (!table || !allowExport || exporting || !rows.length) return;
    const headers = Array.from(table.querySelectorAll<HTMLTableCellElement>("thead [data-export-cell]"), (cell) =>
      cell.innerText.trim(),
    );
    const values = Array.from(table.tBodies[0]?.rows ?? [], (row) =>
      Array.from(row.querySelectorAll<HTMLTableCellElement>("[data-export-cell]"), (cell) => cell.innerText.trim()),
    );
    if (!headers.length || !values.length) return;
    setExporting(true);
    try {
      const { downloadListPage } = await import("./optimus-list-download");
      await downloadListPage({ id, rtl, headers, values, format });
    } catch {
      toast.error(exportsCopy.failure);
    } finally {
      setExporting(false);
    }
  };
  return (
    <section className={styles.directory}>
      <div className={styles.toolbar}>
        {allowCards ? (
          <SegmentedGroup label={rtl ? "تخطيط السجلات" : "Record layout"} className="shrink-0 max-sm:me-auto">
            {([false, true] as const).map((option) => {
              const label = option ? (rtl ? "عرض البطاقات" : "Card view") : rtl ? "عرض القائمة" : "List view";
              return (
                <Segment
                  key={label}
                  active={cards === option}
                  className="h-9"
                  aria-label={label}
                  title={label}
                  onClick={() => openLayout(option)}
                >
                  {option ? <LayoutGrid aria-hidden /> : <List aria-hidden />}
                </Segment>
              );
            })}
          </SegmentedGroup>
        ) : null}
        {toolbar ? <div className={styles.toolbarContent}>{toolbar}</div> : <div className={styles.toolbarContent} />}
        <DropdownMenu
          listStyle
          dir={rtl ? "rtl" : "ltr"}
          trigger={
            allowExport || csvLink || csv ? (
              <Button
                variant="outline"
                className="h-10 shrink-0 px-3"
                aria-label={exportsCopy.exportMenu}
                title={exportsCopy.exportMenu}
              >
                <Download aria-hidden />
                <span className="max-sm:hidden">{exportsCopy.export}</span>
              </Button>
            ) : (
              <Button
                variant="outline"
                size="icon"
                className={styles.tools}
                aria-label={exportsCopy.menu}
                title={exportsCopy.menu}
              >
                <Ellipsis aria-hidden="true" />
              </Button>
            )
          }
          items={[
            { type: "label", label: exportsCopy.menu },
            ...(csvLink ? [{ ...csvLink, icon: <FileSpreadsheet /> }] : []),
            ...(csv && rows.length
              ? [
                  {
                    label: csv.label,
                    icon: <FileSpreadsheet />,
                    disabled: exporting,
                    onSelect: () => void downloadCsv(),
                  },
                ]
              : []),
            ...(allowExport && rows.length
              ? [
                  { label: exportsCopy.pdf, icon: <FileText />, disabled: exporting, onSelect: () => download("pdf") },
                  {
                    label: exportsCopy.excel,
                    icon: <FileSpreadsheet />,
                    disabled: exporting,
                    onSelect: () => download("xlsx"),
                  },
                ]
              : []),
            {
              label: exportsCopy.refresh,
              icon: <RefreshCw />,
              disabled: refreshing,
              onSelect: () => startRefresh(() => router.refresh()),
            },
          ]}
        />
        <Popover
          align="end"
          label={labels.columns}
          className={cn(styles.popover, "platform-list-panel platform-list-columns")}
          trigger={
            <Button
              variant="outline"
              size="icon"
              className={styles.tools}
              aria-label={labels.columns}
              title={labels.columns}
            >
              <SlidersHorizontal aria-hidden />
            </Button>
          }
        >
          <div className={styles.popoverHeading}>
            <Columns3 size={18} aria-hidden />
            <strong>{labels.columns}</strong>
            <span>
              {visible.length}/{columns.length}
            </span>
          </div>
          <p id={reorderHelpId} className={styles.reorderHelp}>
            {rtl
              ? "اسحب المقبض أو استخدم مفاتيح الأسهم لإعادة الترتيب."
              : "Drag the grip to reorder. You can also use the arrow keys."}
          </p>
          <p className="sr-only" aria-live="polite">
            {announcement}
          </p>
          <ul className={styles.columnList}>
            {order.map((name, index) => {
              const column = all.get(name)!;
              const checked = !hidden.has(name);
              return (
                <li
                  key={name}
                  data-column-key={name}
                  className={cn(
                    dragSource === name && styles.dragSource,
                    dropTarget === name && dragSource !== name && styles.dropTarget,
                  )}
                >
                  <button
                    type="button"
                    className={styles.drag}
                    aria-label={(rtl ? "إعادة ترتيب: " : "Reorder: ") + column.label}
                    aria-describedby={reorderHelpId}
                    title={rtl ? "اسحب لإعادة الترتيب" : "Drag to reorder"}
                    onPointerDown={(event) => {
                      if (!event.isPrimary || event.button !== 0) return;
                      if (event.pointerType === "mouse") event.preventDefault();
                      event.currentTarget.focus({ preventScroll: true });
                      event.currentTarget.setPointerCapture(event.pointerId);
                      dragging.current = { source: name, pointer: event.pointerId, y: event.clientY };
                      setDragSource(name);
                    }}
                    onPointerMove={(event) => {
                      if (dragging.current?.pointer !== event.pointerId) return;
                      if (Math.abs(event.clientY - dragging.current.y) < 5) return;
                      setDropTarget(rowAt(event.currentTarget, event.clientX, event.clientY));
                    }}
                    onPointerUp={(event) => {
                      const drag = dragging.current;
                      if (drag?.pointer !== event.pointerId) return;
                      const target = rowAt(event.currentTarget, event.clientX, event.clientY);
                      if (Math.abs(event.clientY - drag.y) >= 5 && target) move(drag.source, target);
                      clearDrag();
                    }}
                    onPointerCancel={clearDrag}
                    onLostPointerCapture={clearDrag}
                    onKeyDown={(event) => {
                      if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
                      event.preventDefault();
                      event.stopPropagation();
                      const next = order[index + (event.key === "ArrowUp" ? -1 : 1)];
                      if (next) {
                        move(name, next);
                        const handle = event.currentTarget;
                        requestAnimationFrame(() => handle.focus({ preventScroll: true }));
                      }
                    }}
                  >
                    <GripVertical size={16} aria-hidden="true" />
                  </button>
                  <label>
                    <input
                      type="checkbox"
                      checked={checked}
                      disabled={column.required || (checked && visible.length <= 1)}
                      onChange={() => {
                        const next = new Set(hidden);
                        if (checked) next.add(name);
                        else next.delete(name);
                        writePreferences(key, {
                          order,
                          hidden: [...next],
                          pinned: next.has(pinned ?? "") ? null : pinned,
                        });
                      }}
                    />
                    <span>{column.label}</span>
                  </label>
                  <div className={styles.reorder}>
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      disabled={!checked}
                      aria-pressed={pinned === name}
                      onClick={() =>
                        writePreferences(key, { order, hidden: [...hidden], pinned: pinned === name ? null : name })
                      }
                      aria-label={
                        (pinned === name ? (rtl ? "إلغاء التثبيت: " : "Unpin: ") : rtl ? "تثبيت: " : "Pin: ") +
                        column.label
                      }
                    >
                      <Pin aria-hidden />
                    </Button>
                  </div>
                </li>
              );
            })}
          </ul>
          <Button
            variant="ghost"
            size="sm"
            className={styles.reset}
            onClick={() => writePreferences(key, { order: [], hidden: [] })}
          >
            <RotateCcw aria-hidden />
            {labels.reset}
          </Button>
          {adjustable && !cards ? (
            <div className="hidden flex-wrap gap-2 border-t border-border p-2 md:flex">
              <Button type="button" variant="outline" size="sm" disabled={!rows.length} onClick={fitWidths}>
                {rtl ? "ملاءمة الأعمدة للمحتوى" : "Fit columns to content"}
              </Button>
              {widths.size ? (
                <Button type="button" variant="ghost" size="sm" onClick={() => restoreWidths()}>
                  {rtl ? "استعادة العروض" : "Restore widths"}
                </Button>
              ) : null}
            </div>
          ) : null}
          {table ? (
            <div className="space-y-2 border-t border-border pt-3">
              <p className="text-xs text-muted">
                {cloud?.state === "unconfigured"
                  ? syncCopy.local
                  : cloud?.state === "error"
                    ? syncCopy.error
                    : syncCopy.hint}
              </p>
              {cloud?.state === "ready" ? (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  loading={syncPending}
                  disabled={syncPending}
                  onClick={() => {
                    setSyncNotice("");
                    beginSync(async () => {
                      try {
                        const result = await syncOptimusTable(table, {
                          revision: cloud.data.revision,
                          layout: { order, hidden: [...hidden], pinned },
                        });
                        if (result.state === "conflict") {
                          setSyncResult({ key, result: await syncOptimusTable(table) });
                          setSyncNotice(syncCopy.conflict);
                          return;
                        }
                        if (result.state !== "ready") {
                          setSyncNotice(syncCopy.error);
                          return;
                        }
                        setSyncResult({ key, result });
                        if (readPreferences(key) === browser) {
                          try {
                            localStorage.removeItem(key);
                            memory.delete(key);
                            window.dispatchEvent(new Event(eventName));
                          } catch {
                            /* Keep this browser's view intact. */
                          }
                        }
                        setSyncNotice(syncCopy.saved);
                      } catch {
                        setSyncNotice(syncCopy.error);
                      }
                    });
                  }}
                >
                  {syncCopy.save}
                </Button>
              ) : null}
              {syncNotice ? (
                <p role="status" className="text-xs text-muted">
                  {syncNotice}
                </p>
              ) : null}
            </div>
          ) : null}
        </Popover>
      </div>
      <div className={styles.frame}>
        <div
          ref={viewport}
          className={styles.viewport}
          tabIndex={scroll.width > 1 ? 0 : undefined}
          role={scroll.width > 1 ? "region" : undefined}
          aria-label={
            scroll.width > 1 ? (rtl ? "أعمدة الجدول القابلة للتمرير" : "Scrollable table columns") : undefined
          }
        >
          {cards && rows.length ? (
            <ul
              aria-label={rtl ? "عرض البطاقات" : "Card view"}
              className="grid min-w-0 grid-cols-1 gap-3 p-3 sm:grid-cols-2 xl:grid-cols-3"
            >
              {rows.map((row) => {
                const [first, ...rest] = tableColumns;
                return (
                  <li key={row.key} className="min-w-0 rounded-xl border border-border bg-surface p-4 text-sm">
                    {first ? (
                      <div className="border-b border-border pb-3 [overflow-wrap:anywhere]">{row.cells[first.key]}</div>
                    ) : null}
                    <dl className="mt-3 grid min-w-0 grid-cols-2 gap-3">
                      {rest.map((column) => (
                        <div key={column.key} className="min-w-0">
                          <dt className="text-xs text-muted">{column.label}</dt>
                          <dd className="mt-1 [overflow-wrap:anywhere]">{row.cells[column.key]}</dd>
                        </div>
                      ))}
                    </dl>
                  </li>
                );
              })}
            </ul>
          ) : (
            <table
              className={cn(styles.table, resized && "table-fixed")}
              style={resized ? { width: `max(100%, ${floor}px)` } : undefined}
            >
              {resized ? (
                <colgroup>
                  {tableColumns.map((column) => (
                    <col key={column.key} style={{ width: widths.get(column.key) }} />
                  ))}
                </colgroup>
              ) : null}
              <thead>
                <tr>
                  {tableColumns.map((column) => (
                    <th
                      key={column.key}
                      scope="col"
                      data-column={adjustable && !isAction(column.key) ? column.key : undefined}
                      data-export-cell={column.key === "actions" ? undefined : ""}
                      aria-sort={tableSortState(column.sort?.direction)}
                      className={cn(
                        cellClass(column),
                        adjustable && column.key !== pinned && !isAction(column.key) && "relative",
                      )}
                    >
                      {column.sort ? (
                        <Link
                          href={column.sort.href}
                          aria-label={tableSortLabel(column.label, rtl ? "ar" : "en")}
                          className="inline-flex items-center gap-1 rounded-md hover:text-primary"
                        >
                          {column.label}
                          {column.sort.direction === "asc" ? (
                            <ArrowUp aria-hidden className="size-3.5" />
                          ) : column.sort.direction === "desc" ? (
                            <ArrowDown aria-hidden className="size-3.5" />
                          ) : (
                            <ArrowDownUp aria-hidden className="size-3.5" />
                          )}
                        </Link>
                      ) : (
                        (column.heading ?? column.label)
                      )}
                      {adjustable && !isAction(column.key) ? (
                        <RecordResizeHandle
                          label={column.label}
                          arabic={rtl}
                          width={widths.get(column.key)}
                          onSave={(width) => saveWidth(column.key, width)}
                        />
                      ) : null}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.length ? (
                  rows.map((row) => (
                    <tr key={row.key}>
                      {tableColumns.map((column, index) =>
                        index === 0 && column.required ? (
                          <th
                            key={column.key}
                            scope="row"
                            data-export-cell={column.key === "actions" ? undefined : ""}
                            className={cn(styles.rowHeading, column.className, column.key === pinned && styles.pinned)}
                          >
                            {row.cells[column.key]}
                          </th>
                        ) : (
                          <td
                            key={column.key}
                            data-export-cell={column.key === "actions" ? undefined : ""}
                            className={cellClass(column)}
                          >
                            {column.key === mobileActionKey &&
                            !column.menu &&
                            row.cells[column.key] != null &&
                            row.cells[column.key] !== "—" ? (
                              <details className={styles.actionDisclosure}>
                                <summary aria-label={column.label}>
                                  <Ellipsis size={18} aria-hidden />
                                </summary>
                                <div className={styles.actionItems}>{row.cells[column.key]}</div>
                              </details>
                            ) : (
                              row.cells[column.key]
                            )}
                          </td>
                        ),
                      )}
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan={Math.max(visible.length, 1)} className={styles.empty}>
                      {emptyState ?? labels.empty}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          )}
        </div>
        {scroll.width > 1 ? (
          <div className={styles.scroll}>
            <MoveHorizontal size={15} aria-hidden />
            <span>{rtl ? "تمرير الأعمدة" : "Scroll columns"}</span>
            <div className={styles.scrollTrack} aria-hidden>
              <span style={{ insetInlineStart: Math.min(84, (scroll.offset / scroll.width) * 84) + "%" }} />
            </div>
            <Button
              variant="ghost"
              size="icon-sm"
              onClick={() => scrollBy(-1)}
              disabled={scroll.offset <= 1}
              aria-label={rtl ? "إلى الأعمدة السابقة" : "Previous columns"}
            >
              <ChevronLeft className="rtl:rotate-180" aria-hidden />
            </Button>
            <Button
              variant="ghost"
              size="icon-sm"
              onClick={() => scrollBy(1)}
              disabled={scroll.offset >= scroll.width - 1}
              aria-label={rtl ? "إلى الأعمدة التالية" : "Next columns"}
            >
              <ChevronRight className="rtl:rotate-180" aria-hidden />
            </Button>
          </div>
        ) : null}
        {footer ? <div className={styles.footer}>{footer}</div> : null}
      </div>
    </section>
  );
}
