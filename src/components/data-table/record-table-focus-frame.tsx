"use client";

import { Maximize, Minimize } from "lucide-react";
import { useLocale } from "next-intl";
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { shouldExitTableFocus, tableFocusMode, type TableFocusMode } from "./record-table-focus-model";

const interactive = ["a[href]", "button", "input", "select", "textarea", "[tabindex]"].join(",");
function containedTabStops(container: HTMLElement) {
  return [...container.querySelectorAll<HTMLElement>(interactive)].filter(
    (element) =>
      !element.hasAttribute("data-table-focus-loop") &&
      element.tabIndex >= 0 &&
      !element.matches(":disabled") &&
      !element.closest("[inert],[hidden]") &&
      element.getClientRects().length > 0,
  );
}
function modeFor(root: HTMLElement) {
  const styles: CSSStyleDeclaration[] = [];
  let ancestor = root.parentElement;
  while (ancestor) {
    styles.push(getComputedStyle(ancestor));
    ancestor = ancestor.parentElement;
  }
  return tableFocusMode(styles);
}
function lockBackground(root: HTMLElement) {
  const changed: HTMLElement[] = [];
  let active: HTMLElement | null = root;
  // Only already-present siblings are made inert. New Radix portals (menus,
  // popovers and confirmation dialogs opened from the table) remain interactive.
  while (active && active !== document.body) {
    const parent: HTMLElement | null = active.parentElement;
    if (!parent) break;
    for (const sibling of parent.children) {
      if (
        sibling !== active &&
        sibling instanceof HTMLElement &&
        !sibling.inert &&
        !sibling.matches("[data-sonner-toaster]")
      ) {
        sibling.inert = true;
        changed.push(sibling);
      }
    }
    active = parent;
  }
  const oldOverflow = document.body.style.overflow;
  document.body.style.overflow = "hidden";
  return () => {
    changed.forEach((sibling) => {
      sibling.inert = false;
    });
    document.body.style.overflow = oldOverflow;
  };
}

const FocusToggle = createContext<ReactNode>(null);

/** The focus button, for the table's own view bar. While focus mode is on, the frame's header holds it instead. */
export function RecordTableFocusToggle() {
  return useContext(FocusToggle);
}

export function RecordTableFocusFrame({ scope, children }: { scope?: string; children: ReactNode }) {
  const ar = useLocale() === "ar";
  const t = (en: string, arabic: string) => (ar ? arabic : en);
  const frame = useRef<HTMLDivElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState<{ scope: string; mode: TableFocusMode; height: number }>();
  const state = scope && open?.scope === scope ? open : undefined;
  const active = Boolean(state);
  const viewport = state?.mode === "viewport";
  const title = viewport ? t("Table focus mode", "وضع التركيز على الجدول") : t("Expanded table", "الجدول الموسّع");

  useEffect(() => {
    const root = frame.current;
    if (!active || !root) return;
    const unlock = viewport ? lockBackground(root) : undefined;
    toggle.current?.focus({ preventScroll: true });
    const media = window.matchMedia("(min-width: 48rem)");
    function close() {
      setOpen(undefined);
      requestAnimationFrame(() => {
        if (media.matches) toggle.current?.focus({ preventScroll: true });
      });
    }
    function onResize() {
      if (!media.matches) close();
    }
    function onKey(event: KeyboardEvent) {
      const target = event.target;
      if (shouldExitTableFocus(event, target instanceof Node && Boolean(root?.contains(target)))) {
        event.preventDefault();
        close();
      }
    }
    media.addEventListener("change", onResize);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      media.removeEventListener("change", onResize);
      unlock?.();
    };
  }, [active, viewport, scope]);

  function switchMode() {
    if (!scope || !frame.current) return;
    if (active) {
      setOpen(undefined);
      requestAnimationFrame(() => toggle.current?.focus({ preventScroll: true }));
      return;
    }
    const root = frame.current;
    setOpen({ scope, mode: modeFor(root), height: root.getBoundingClientRect().height });
  }
  const button = scope ? (
    <Button
      ref={toggle}
      variant={active ? "outline" : "ghost"}
      size="sm"
      type="button"
      className="max-md:hidden"
      aria-pressed={active}
      onClick={switchMode}
    >
      {active ? <Minimize aria-hidden /> : <Maximize aria-hidden />}
      {active
        ? viewport
          ? t("Exit focus mode", "الخروج من وضع التركيز")
          : t("Exit expanded table", "إغلاق الجدول الموسّع")
        : t("Focus on table", "التركيز على الجدول")}
    </Button>
  ) : null;
  return (
    <FocusToggle.Provider value={active ? null : button}>
      <div aria-hidden hidden={!viewport} style={viewport ? { height: state.height } : undefined} />
      <div
        ref={frame}
        role={viewport ? "dialog" : undefined}
        aria-label={viewport ? title : undefined}
        className={cn(
          "min-w-0",
          viewport && "fixed inset-0 z-40 overflow-auto overscroll-contain bg-surface",
          state?.mode === "expanded" &&
            "max-h-[85dvh] overflow-auto overscroll-contain rounded-lg border border-border",
        )}
      >
        {viewport ? (
          <span
            data-table-focus-loop
            tabIndex={0}
            className="sr-only"
            onFocus={() => frame.current && containedTabStops(frame.current).at(-1)?.focus()}
          />
        ) : null}
        {active ? (
          <div className="sticky top-0 z-30 hidden items-center justify-between gap-3 border-b border-border bg-surface px-4 py-2 md:flex">
            <h2 className="text-sm font-semibold">{title}</h2>
            {button}
          </div>
        ) : null}
        {children}
        {viewport ? (
          <span
            data-table-focus-loop
            tabIndex={0}
            className="sr-only"
            onFocus={() => frame.current && containedTabStops(frame.current)[0]?.focus()}
          />
        ) : null}
      </div>
    </FocusToggle.Provider>
  );
}
