"use client";

import { Copy, Ellipsis, ExternalLink, Hash, Zap } from "lucide-react";
import { useTranslations } from "next-intl";
import { createContext, useContext, useState } from "react";
import { RecordQuickEditModal } from "@/components/shared/record-quick-edit";
import type { QuickEditTable } from "@/features/records/quick-edit-model";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { DropdownMenu } from "@/components/ui/overlay";
import { copyRecordRowId, copyRecordRowLink, recordRowDetailPath } from "./record-row-menu-model";

/** The table whose rows may be edited here, or null when the reader cannot edit any of them. */
export const RowQuickEdit = createContext<QuickEditTable | null>(null);

export function RecordRowMenu({
  rowId,
  name,
  href,
  locale,
  readOnly = false,
}: {
  rowId: string;
  /** Tells one row's button from the next for people who listen to the page. */
  name?: string;
  href: string;
  locale: string;
  /** This reader may open the row but not change it. */
  readOnly?: boolean;
}) {
  const path = recordRowDetailPath(rowId, href, locale);
  const tableEdit = useContext(RowQuickEdit);
  const editTable = readOnly ? null : tableEdit;
  const quick = useTranslations("quickEdit");
  const [editing, setEditing] = useState(false);
  if (!path) return null;
  const ar = locale === "ar";
  const t = (en: string, arabic: string) => (ar ? arabic : en);
  const writer = () => {
    const clipboard = navigator.clipboard;
    return typeof clipboard?.writeText === "function" ? (text: string) => clipboard.writeText(text) : undefined;
  };
  async function copyId() {
    if (await copyRecordRowId(rowId, writer())) toast.success(t("Record ID copied.", "تم نسخ معرّف السجل."));
    else toast.error(t("Could not copy the record ID.", "تعذر نسخ معرّف السجل."));
  }
  async function copy() {
    if (!path) return;
    const copied = await copyRecordRowLink(window.location.origin, path, writer());
    if (copied) toast.success(t("Record link copied.", "تم نسخ رابط السجل."));
    else
      toast.error(
        t(
          "Could not copy. Open the record and copy the address instead.",
          "تعذر النسخ. افتح السجل وانسخ العنوان بدلاً من ذلك.",
        ),
      );
  }
  return (
    <>
      <DropdownMenu
        dir={ar ? "rtl" : "ltr"}
        align="end"
        trigger={
          <Button
            size="icon-sm"
            variant="ghost"
            type="button"
            className="min-h-11 min-w-11 shrink-0 md:min-h-8 md:min-w-8"
            aria-label={[t("Record actions", "إجراءات السجل"), name].filter(Boolean).join(": ")}
          >
            <Ellipsis aria-hidden />
          </Button>
        }
        items={[
          { label: t("Open record", "فتح السجل"), icon: <ExternalLink aria-hidden />, href: path },
          ...(editTable
            ? [{ label: quick("title"), icon: <Zap aria-hidden />, onSelect: () => setEditing(true) }]
            : []),
          { label: t("Copy record link", "نسخ رابط السجل"), icon: <Copy aria-hidden />, onSelect: () => void copy() },
          { label: t("Copy record ID", "نسخ معرّف السجل"), icon: <Hash aria-hidden />, onSelect: () => void copyId() },
        ]}
      />
      {editing && editTable ? (
        <RecordQuickEditModal table={editTable} id={rowId} onClose={() => setEditing(false)} />
      ) : null}
    </>
  );
}
