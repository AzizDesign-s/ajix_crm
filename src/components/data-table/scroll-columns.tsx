"use client";

import { ChevronLeft, ChevronRight, MoveHorizontal } from "lucide-react";
import { useLocale } from "next-intl";
import { useEffect, useState, type RefObject } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/** Says that a table has more columns to the side, and moves to them. Shows nothing when everything fits. */
export function ScrollColumns({
  viewport,
  watch,
  className,
}: {
  viewport: RefObject<HTMLElement | null>;
  /** Changes when the columns change. */
  watch?: string;
  className?: string;
}) {
  const rtl = useLocale() === "ar";
  const [scroll, setScroll] = useState({ width: 0, offset: 0 });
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
  }, [viewport, watch]);
  if (scroll.width <= 1) return null;
  const move = (direction: number) => {
    const element = viewport.current;
    if (!element) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    element.scrollBy({
      left: direction * (rtl ? -1 : 1) * Math.max(160, element.clientWidth * 0.7),
      behavior: reduced ? "instant" : "smooth",
    });
  };
  return (
    <div
      className={cn("flex min-h-11 items-center gap-2 border-t border-border px-3 py-1 text-xs text-muted", className)}
    >
      <MoveHorizontal size={15} aria-hidden />
      <span>{rtl ? "تمرير الأعمدة" : "Scroll columns"}</span>
      <div className="relative h-1 flex-1 rounded-full bg-border" aria-hidden>
        <span
          className="absolute h-full w-[16%] rounded-full bg-muted"
          style={{ insetInlineStart: Math.min(84, (scroll.offset / scroll.width) * 84) + "%" }}
        />
      </div>
      <Button
        variant="ghost"
        size="icon-sm"
        onClick={() => move(-1)}
        disabled={scroll.offset <= 1}
        aria-label={rtl ? "إلى الأعمدة السابقة" : "Previous columns"}
      >
        <ChevronLeft className="rtl:rotate-180" aria-hidden />
      </Button>
      <Button
        variant="ghost"
        size="icon-sm"
        onClick={() => move(1)}
        disabled={scroll.offset >= scroll.width - 1}
        aria-label={rtl ? "إلى الأعمدة التالية" : "Next columns"}
      >
        <ChevronRight className="rtl:rotate-180" aria-hidden />
      </Button>
    </div>
  );
}
