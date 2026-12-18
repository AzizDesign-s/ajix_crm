"use client";

import {
  ChevronLeft,
  ChevronRight,
  Columns3,
  GripVertical,
  MoveHorizontal,
  Pin,
  RotateCcw,
  SlidersHorizontal,
} from "lucide-react";
import { useLocale } from "next-intl";
import { useEffect, useId, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Popover } from "@/components/ui/overlay";
import { cn } from "@/lib/utils";
import { reorderOptimusColumns, resolveOptimusColumns } from "./optimus-table-model";
import styles from "./optimus-table.module.css";

type Column = { key: string; label: string; className?: string; required?: boolean; heading?: ReactNode };
type Row = { key: string; cells: Record<string, ReactNode> };
type Labels = { columns: string; reset: string; empty: string };
type Preferences = { order: string[]; hidden: string[]; pinned?: string | null };
const eventName = "ajix-optimus-table-columns";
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
}: {
  id: string;
  columns: Column[];
  rows: Row[];
  labels: Labels;
  toolbar?: ReactNode;
  footer?: ReactNode;
}) {
  const rtl = useLocale() === "ar";
  const key = "ajix-table-columns:v1:" + id;
  const raw = useSyncExternalStore(
    subscribe,
    () => readPreferences(key),
    () => "",
  );
  const { order, hidden, all, pinned } = resolveOptimusColumns(columns, raw);
  const displayed = pinned ? [pinned, ...order.filter((name) => name !== pinned)] : order;
  const visible = displayed.filter((name) => !hidden.has(name)).map((name) => all.get(name)!);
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

  return (
    <section className={styles.frame}>
      <div className={styles.toolbar}>
        {toolbar ? <div className={styles.toolbarContent}>{toolbar}</div> : <div className={styles.toolbarContent} />}
        <Popover
          align="end"
          label={labels.columns}
          className={styles.popover}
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
        </Popover>
      </div>
      <div
        ref={viewport}
        className={styles.viewport}
        tabIndex={scroll.width > 1 ? 0 : undefined}
        role={scroll.width > 1 ? "region" : undefined}
        aria-label={scroll.width > 1 ? (rtl ? "أعمدة الجدول القابلة للتمرير" : "Scrollable table columns") : undefined}
      >
        <table className={styles.table}>
          <thead>
            <tr>
              {visible.map((column) => (
                <th
                  key={column.key}
                  scope="col"
                  className={cn(column.className, column.key === pinned && styles.pinned)}
                >
                  {column.heading ?? column.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.length ? (
              rows.map((row) => (
                <tr key={row.key}>
                  {visible.map((column, index) =>
                    index === 0 && column.required ? (
                      <th
                        key={column.key}
                        scope="row"
                        className={cn(styles.rowHeading, column.className, column.key === pinned && styles.pinned)}
                      >
                        {row.cells[column.key]}
                      </th>
                    ) : (
                      <td key={column.key} className={cn(column.className, column.key === pinned && styles.pinned)}>
                        {row.cells[column.key]}
                      </td>
                    ),
                  )}
                </tr>
              ))
            ) : (
              <tr>
                <td colSpan={Math.max(visible.length, 1)} className={styles.empty}>
                  {labels.empty}
                </td>
              </tr>
            )}
          </tbody>
        </table>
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
    </section>
  );
}
