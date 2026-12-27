"use client";

import { Download } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/overlay";
import { EXPORT_TYPES } from "@/lib/export-format";

const known = ["two_factor_required", "rate_limited", "export_too_large", "export_incomplete"] as const;

export function FullExportButton() {
  const t = useTranslations("fullExport");
  const tc = useTranslations("common");
  const locale = useLocale();
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  async function download() {
    setMessage(null);
    try {
      const response = await fetch("/api/export/workspace", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ locale }),
        cache: "no-store",
      });
      if (!response.ok || !response.headers.get("content-type")?.startsWith(EXPORT_TYPES.xlsx)) {
        const body = (await response.json().catch(() => null)) as { error?: { code?: string } | string } | null;
        const code = typeof body?.error === "object" ? body.error.code : undefined;
        const reason = known.find((item) => item === code);
        setMessage({ ok: false, text: reason ? t(`error.${reason}`) : t("error.other") });
        return;
      }
      const url = URL.createObjectURL(await response.blob());
      const link = document.createElement("a");
      link.href = url;
      link.download = `workspace-${new Date().toISOString().slice(0, 10)}.xlsx`;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
      setMessage({ ok: true, text: t("done") });
    } catch {
      setMessage({ ok: false, text: t("error.other") });
    }
  }
  return (
    <div className="space-y-2">
      <ConfirmDialog
        trigger={
          <Button type="button" variant="outline">
            <Download aria-hidden />
            {t("action")}
          </Button>
        }
        title={t("confirmTitle")}
        body={t("confirmBody")}
        confirmLabel={t("action")}
        cancelLabel={tc("cancel")}
        onConfirm={download}
      />
      {message ? (
        <p
          role={message.ok ? "status" : "alert"}
          className={message.ok ? "text-sm text-success" : "text-sm text-danger"}
        >
          {message.text}
        </p>
      ) : null}
    </div>
  );
}
