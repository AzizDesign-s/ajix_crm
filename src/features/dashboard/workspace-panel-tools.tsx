"use client";

import { Download, RefreshCw } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { exportDashboardPanel } from "./workspace-panel-action";
import { panelBase, type PanelDays } from "./workspace-widget-layout";

/** Refresh and download for one panel. The file is made on the server and recorded in the audit log. */
export function WorkspacePanelTools({
  id,
  title,
  days,
  who,
  canExport,
  onRefresh,
}: {
  id: string;
  title: string;
  days: number;
  who?: string;
  canExport: boolean;
  onRefresh: () => void;
}) {
  const t = useTranslations("dashboardPanels");
  const locale = useLocale();
  const [pending, start] = useTransition();
  const [message, setMessage] = useState<"exported" | "exportEmpty" | "exportFailed" | null>(null);
  const download = () =>
    start(async () => {
      setMessage(null);
      try {
        const result = await exportDashboardPanel({
          panel: panelBase(id),
          days: days as PanelDays,
          locale: locale === "ar" ? "ar" : "en",
          ...(who ? { who } : {}),
        });
        if (!result.ok) return setMessage("exportFailed");
        if (!result.csv) return setMessage("exportEmpty");
        const url = URL.createObjectURL(new Blob([result.csv], { type: "text/csv;charset=utf-8" }));
        const link = document.createElement("a");
        link.href = url;
        link.download = `${panelBase(id)}.csv`;
        link.click();
        window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
        setMessage("exported");
      } catch {
        setMessage("exportFailed");
      }
    });
  return (
    <span className="inline-flex flex-wrap items-center gap-1">
      <Button
        type="button"
        size="icon-sm"
        variant="ghost"
        aria-label={t("refresh", { name: title })}
        title={t("refresh", { name: title })}
        onClick={onRefresh}
      >
        <RefreshCw aria-hidden />
      </Button>
      {canExport ? (
        <Button
          type="button"
          size="icon-sm"
          variant="ghost"
          loading={pending}
          aria-label={t("export", { name: title })}
          title={t("export", { name: title })}
          onClick={download}
        >
          <Download aria-hidden />
        </Button>
      ) : null}
      {message ? (
        <span
          role={message === "exportFailed" ? "alert" : "status"}
          className={message === "exportFailed" ? "text-xs text-danger" : "text-xs text-muted"}
        >
          {t(message)}
        </span>
      ) : null}
    </span>
  );
}
