"use client";

import { Copy, Link2 } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover } from "@/components/ui/overlay";
import { recordCopyPath } from "./record-copy-model";

export function RecordCopyActions({ kind, id }: { kind: string; id: string }) {
  const locale = useLocale();
  const t = useTranslations("recordCopy");
  const [notice, setNotice] = useState<"copied" | "manual" | null>(null);
  const [manualValue, setManualValue] = useState("");
  const path = recordCopyPath(locale, kind, id);
  if (!path) return null;
  async function copy(mode: "id" | "link") {
    const value = mode === "id" ? id : window.location.origin + path;
    try {
      await navigator.clipboard.writeText(value);
      setManualValue("");
      setNotice("copied");
    } catch {
      setManualValue(value);
      setNotice("manual");
    }
  }
  return (
    <Popover
      label={t("title")}
      align="end"
      className="w-72 max-w-[calc(100vw-2rem)] space-y-3"
      onOpenChange={(open) => {
        if (!open) {
          setNotice(null);
          setManualValue("");
        }
      }}
      trigger={
        <Button type="button" variant="outline" size="icon" aria-label={t("title")} title={t("title")}>
          <Link2 aria-hidden />
        </Button>
      }
    >
      <p className="text-sm font-semibold">{t("title")}</p>
      <p className="text-xs text-muted">{t("help")}</p>
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" size="sm" onClick={() => void copy("id")}>
          <Copy aria-hidden />
          {t("id")}
        </Button>
        <Button type="button" variant="outline" size="sm" onClick={() => void copy("link")}>
          <Link2 aria-hidden />
          {t("link")}
        </Button>
      </div>
      {manualValue ? (
        <Input
          readOnly
          value={manualValue}
          dir="ltr"
          aria-label={t("manualValue")}
          onFocus={(event) => event.currentTarget.select()}
        />
      ) : null}
      <p role="status" className="text-xs text-muted">
        {notice ? t(notice) : ""}
      </p>
    </Popover>
  );
}
