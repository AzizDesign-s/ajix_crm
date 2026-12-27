"use client";
import { PanelLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover } from "@/components/ui/overlay";
import { useTranslations } from "next-intl";
import { useId } from "react";
import dashboardShell from "./dashboard-shell.module.css";
import { minSidebarWidth, maxSidebarWidth } from "./sidebar-width-model";
export function SidebarWidthControl({
  width,
  defaultWidth,
  onChange,
}: {
  width: number | null;
  defaultWidth: number;
  onChange: (width: number | null) => void;
}) {
  const t = useTranslations("sidebarWidth"),
    tc = useTranslations("common");
  const id = useId();
  const effective = width ?? defaultWidth;
  return (
    <Popover
      label={t("title")}
      className="w-60 max-w-[calc(100vw-1rem)]"
      trigger={
        <Button
          variant="ghost"
          size="sm"
          className={"w-full justify-start text-muted " + dashboardShell.sidebarWidthControl}
          title={t("title")}
        >
          <PanelLeft aria-hidden className="rtl:rotate-180" />
          {t("title")}
        </Button>
      }
    >
      <div className="space-y-3">
        <p className="text-xs text-muted">{t("browserOnly")}</p>
        <label htmlFor={id} className="flex items-center justify-between text-sm">
          {t("title")}
          <output className="tabular-nums">{t("pixels", { width: effective })}</output>
        </label>
        <input
          id={id}
          type="range"
          className="w-full accent-primary"
          min={minSidebarWidth}
          max={maxSidebarWidth}
          step={8}
          value={effective}
          onChange={(e) => onChange(Number(e.target.value))}
        />
        <Button variant="outline" size="sm" onClick={() => onChange(null)} disabled={width === null}>
          {tc("reset")}
        </Button>
      </div>
    </Popover>
  );
}
