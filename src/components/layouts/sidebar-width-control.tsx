"use client";

import { useTranslations } from "next-intl";
import { useId } from "react";
import { Button } from "@/components/ui/button";
import { useHydrated } from "@/hooks/use-hydrated";
import { useUiStore } from "@/stores/ui";
import { maxSidebarWidth, minSidebarWidth, normalizeSidebarWidth } from "./sidebar-width-model";

const DEFAULT_WIDTH = 256;

/** Lives with the other display settings, so the sidebar itself stays for navigation. */
export function SidebarWidthControl() {
  const t = useTranslations("sidebarWidth"),
    tc = useTranslations("common");
  const id = useId();
  const saved = useUiStore((s) => s.sidebarWidth);
  const save = useUiStore((s) => s.setSidebarWidth);
  const width = useHydrated() ? normalizeSidebarWidth(saved) : null;
  const effective = width ?? DEFAULT_WIDTH;
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-3 text-sm">
        <label htmlFor={id} className="font-medium">
          {t("title")}
        </label>
        <output htmlFor={id} className="text-muted tabular-nums">
          {t("pixels", { width: effective })}
        </output>
      </div>
      <div className="flex items-center gap-3">
        <input
          id={id}
          type="range"
          className="min-w-0 flex-1 accent-primary"
          aria-describedby={id + "-hint"}
          min={minSidebarWidth}
          max={maxSidebarWidth}
          step={8}
          value={effective}
          onChange={(event) => save(Number(event.target.value))}
        />
        <Button variant="outline" size="sm" onClick={() => save(null)} disabled={width === null}>
          {tc("reset")}
        </Button>
      </div>
      <p id={id + "-hint"} className="text-xs text-muted">
        {t("browserOnly")}
      </p>
    </div>
  );
}
