"use client";

import { useEffect, useId, useRef, useState, useSyncExternalStore } from "react";
import {
  clampRecordWidth,
  clearStoredRecordWidths,
  fittedRecordWidth,
  recordWidthStorageKey,
  decodeRecordWidths,
  defaultRecordWidth,
  minRecordWidth,
  maxRecordWidth,
  recordResizeKey,
} from "./record-column-widths-model";

const changed = "ajix-record-widths-changed";
function subscribe(fn: () => void) {
  window.addEventListener("storage", fn);
  window.addEventListener(changed, fn);
  return () => {
    window.removeEventListener("storage", fn);
    window.removeEventListener(changed, fn);
  };
}
function read(key: string) {
  try {
    return key ? (localStorage.getItem(key) ?? "") : "";
  } catch {
    return "";
  }
}

/** Measures the heading and the rows on screen for one column. Long text counts as one line. */
export function measureRecordColumn(heading: HTMLTableCellElement) {
  const table = heading.closest("table");
  const frame = table?.parentElement;
  if (!table || !frame) return null;
  const cells = [heading];
  for (const row of table.tBodies[0]?.rows ?? []) {
    const cell = row.cells[heading.cellIndex];
    if (cell && cell.colSpan === 1) cells.push(cell);
  }
  const probes = cells.map((cell) => {
    const style = getComputedStyle(cell);
    const probe = document.createElement("div");
    probe.setAttribute("aria-hidden", "true");
    probe.inert = true;
    probe.style.cssText =
      "position:absolute;visibility:hidden;width:max-content;white-space:nowrap;pointer-events:none";
    probe.style.font = style.font;
    probe.style.letterSpacing = style.letterSpacing;
    probe.style.textTransform = style.textTransform;
    probe.append(...Array.from(cell.childNodes, (node) => node.cloneNode(true)));
    return { probe, spacing: parseFloat(style.paddingInlineStart) + parseFloat(style.paddingInlineEnd) };
  });
  frame.append(...probes.map(({ probe }) => probe));
  const width = fittedRecordWidth(
    probes.map(({ probe, spacing }) => probe.getBoundingClientRect().width + spacing),
    4,
  );
  probes.forEach(({ probe }) => probe.remove());
  return width;
}

export function useRecordColumnWidths(scope: string | undefined, allowed: ReadonlySet<string>) {
  const storageKey = recordWidthStorageKey(scope);
  const raw = useSyncExternalStore(
    subscribe,
    () => read(storageKey),
    () => "",
  );
  const [fallback, setFallback] = useState<{ storageKey: string; raw: string }>();
  const widths = decodeRecordWidths(fallback?.storageKey === storageKey ? fallback.raw : raw, allowed);
  function save(column: string, width?: number) {
    saveAll([[column, width]]);
  }
  function saveAll(changes: readonly (readonly [string, number | undefined])[]) {
    const accepted = changes.filter(([column]) => allowed.has(column));
    if (!storageKey || !accepted.length) return;
    const next = decodeRecordWidths(fallback?.storageKey === storageKey ? fallback.raw : read(storageKey), allowed);
    for (const [column, width] of accepted) {
      if (width === undefined) next.delete(column);
      else next.set(column, clampRecordWidth(width));
    }
    const serialized = JSON.stringify(Object.fromEntries(next));
    try {
      localStorage.setItem(storageKey, serialized);
      setFallback(undefined);
      window.dispatchEvent(new Event(changed));
    } catch {
      setFallback({ storageKey, raw: serialized });
    }
  }
  function restore(): "browser" | "session" | "unscoped" {
    if (!storageKey) return "unscoped";
    try {
      clearStoredRecordWidths(localStorage, scope);
      setFallback(undefined);
      window.dispatchEvent(new Event(changed));
      return "browser";
    } catch {
      setFallback({ storageKey, raw: "" });
      return "session";
    }
  }
  return { widths, save, saveAll, restore };
}

export function RecordResizeHandle({
  label,
  arabic,
  width,
  onSave,
}: {
  label: string;
  arabic: boolean;
  width?: number;
  onSave: (width?: number) => void;
}) {
  const drag = useRef<{ id: number; x: number; width: number; rtl: boolean } | null>(null);
  const [live, setLive] = useState<{ width: number; offset: number }>();
  const [measured, setMeasured] = useState<number>();
  const [focused, setFocused] = useState(false);
  const separatorRef = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const column = separatorRef.current?.parentElement;
    if (!focused || !column || typeof ResizeObserver === "undefined") return;
    // Observe the rendered cell, not the saved override. Resetting or a layout
    // reflow can change its natural width without moving keyboard focus.
    const observer = new ResizeObserver(() => {
      setMeasured(clampRecordWidth(column.getBoundingClientRect().width));
    });
    observer.observe(column, { box: "border-box" });
    return () => observer.disconnect();
  }, [focused]);
  const hintId = useId();
  const fit = (separator: HTMLElement) => {
    const heading = separator.closest("th");
    const next = heading ? measureRecordColumn(heading) : null;
    if (next !== null) onSave(next);
  };
  const hint = arabic
    ? "اسحب أو استخدم سهمي اليمين واليسار لتغيير الحجم. انقر مرتين أو اضغط Enter لملاءمة المحتوى، وHome لأضيق عرض، وEnd لأوسع عرض، ومفتاح الحذف لإعادة التعيين. في هذا المتصفح فقط."
    : "Drag or use arrow keys to resize. Double-click or press Enter to fit the content, Home for the narrowest, End for the widest, Delete to reset. This browser only.";
  return (
    <>
      <span id={hintId} className="sr-only">
        {hint}
      </span>
      <span
        ref={separatorRef}
        role="separator"
        tabIndex={0}
        aria-orientation="vertical"
        aria-label={arabic ? "تغيير عرض عمود " + label : "Resize " + label + " column"}
        aria-describedby={hintId}
        title={hint}
        aria-valuemin={minRecordWidth}
        aria-valuemax={maxRecordWidth}
        aria-valuenow={live?.width ?? width ?? measured ?? defaultRecordWidth}
        className="absolute inset-y-0 end-0 z-10 flex w-4 cursor-col-resize touch-none items-center justify-center rounded-sm text-transparent select-none hover:text-primary focus-visible:text-primary"
        onFocus={(event) => {
          setFocused(true);
          setMeasured(
            clampRecordWidth(event.currentTarget.parentElement?.getBoundingClientRect().width ?? defaultRecordWidth),
          );
        }}
        onBlur={() => setFocused(false)}
        onKeyDown={(event) => {
          if (event.key === "Delete" || event.key === "Backspace") {
            event.preventDefault();
            onSave();
            return;
          }
          if (event.key === "Enter") {
            event.preventDefault();
            fit(event.currentTarget);
            return;
          }
          const current =
            width ?? event.currentTarget.parentElement?.getBoundingClientRect().width ?? defaultRecordWidth;
          const next = recordResizeKey(
            event.key,
            current,
            getComputedStyle(event.currentTarget).direction === "rtl",
            event.shiftKey,
          );
          if (next !== undefined) {
            event.preventDefault();
            onSave(next);
          }
        }}
        onPointerDown={(event) => {
          if (!event.isPrimary || event.button !== 0) return;
          event.currentTarget.focus();
          const current =
            width ?? event.currentTarget.parentElement?.getBoundingClientRect().width ?? defaultRecordWidth;
          drag.current = {
            id: event.pointerId,
            x: event.clientX,
            width: current,
            rtl: getComputedStyle(event.currentTarget).direction === "rtl",
          };
          event.currentTarget.setPointerCapture(event.pointerId);
        }}
        onPointerMove={(event) => {
          const start = drag.current;
          if (start?.id === event.pointerId) {
            const sign = start.rtl ? -1 : 1;
            const width = clampRecordWidth(start.width + (event.clientX - start.x) * sign);
            setLive({ width, offset: (width - start.width) * sign });
          }
        }}
        onPointerUp={(event) => {
          const start = drag.current;
          drag.current = null;
          setLive(undefined);
          if (start?.id === event.pointerId && Math.abs(event.clientX - start.x) >= 2) {
            onSave(clampRecordWidth(start.width + (event.clientX - start.x) * (start.rtl ? -1 : 1)));
          }
        }}
        onLostPointerCapture={() => {
          drag.current = null;
          setLive(undefined);
        }}
        onDoubleClick={(event) => fit(event.currentTarget)}
      >
        <span
          aria-hidden
          className={live ? "h-full w-0.5 bg-primary" : "h-5 w-0.5 rounded-full bg-current"}
          style={live ? { transform: "translateX(" + live.offset + "px)" } : undefined}
        />
      </span>
    </>
  );
}
