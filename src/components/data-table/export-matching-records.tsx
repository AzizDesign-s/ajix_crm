"use client";

import { useFormatLocale } from "@/components/format-locale";
import { Download } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useSearchParams } from "next/navigation";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/overlay";
import { formatNumber } from "@/lib/utils";
import { Select } from "@/components/ui/select";
import { FormField } from "@/components/ui/form-field";
import { Link } from "@/i18n/navigation";
import { EXPORT_TYPES, MAX_PDF_EXPORT_ROWS, type ExportFormat } from "@/lib/export-format";
import { MAX_WORKSPACE_EXPORT_ROWS } from "@/lib/workspace-export";

export function ExportMatchingRecords({
  href,
  count,
  columns,
  skipped = 0,
}: {
  href: string;
  count: number;
  columns?: readonly { key: string; label: string }[];
  /** Visible columns that can only be shown on screen. */
  skipped?: number;
}) {
  const locale = useLocale();
  const formatLocale = useFormatLocale();
  const ar = locale === "ar";
  const t = (en: string, arabic: string) => (ar ? arabic : en);
  const filters = useSearchParams().toString();
  const scope = filters + ":" + count + (columns ? ":" + columns.map(({ key }) => key).join(",") : "");
  const [confirmation, setConfirmation] = useState("");
  const [error, setError] = useState("");
  const copy = useTranslations("recordExport");
  const limitCopy = useTranslations("bulkRecords");
  const [format, setFormat] = useState<ExportFormat>("csv");
  const [pending, transition] = useTransition();
  const allowed =
    /^\/api\/export\/(leads|contacts|companies|deals|products)$/.test(href) && Number.isSafeInteger(count);
  if (!allowed || (columns && !columns.length)) return null;
  const limit = format === "pdf" ? MAX_PDF_EXPORT_ROWS : MAX_WORKSPACE_EXPORT_ROWS;
  const overLimit = count > limit;
  const countLabel = formatNumber(count, formatLocale);
  const limitLabel = formatNumber(limit, formatLocale);
  const caption = columns
    ? t("Export visible columns", "تصدير الأعمدة المرئية")
    : t("Export matching records", "تصدير السجلات المطابقة");
  async function download() {
    setError("");
    try {
      const result = await fetch(href, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(
          columns
            ? {
                expectedCount: count,
                filters,
                visibleColumns: columns.map(({ key }) => key),
                locale: ar ? "ar" : "en",
                format,
              }
            : { expectedCount: count, filters, format },
        ),
        cache: "no-store",
      });
      if (!result.ok || !result.headers.get("content-type")?.startsWith(EXPORT_TYPES[format].split(";")[0]!)) {
        setError(
          result.status === 409
            ? t(
                "The results changed. Refresh the list and confirm again.",
                "تغيّرت النتائج. حدّث القائمة وأكّد التصدير مجدداً.",
              )
            : result.status === 429
              ? limitCopy("exportLimit")
              : t(
                  "Could not export the matching records. No file was downloaded.",
                  "تعذر تصدير السجلات المطابقة. لم يتم تنزيل ملف.",
                ),
        );
        return;
      }
      const url = URL.createObjectURL(await result.blob());
      const link = document.createElement("a");
      link.href = url;
      link.download = (href.split("/").at(-1) ?? "records") + (columns ? "-visible-columns." : "-matching.") + format;
      document.body.append(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
      setConfirmation("");
    } catch {
      setError(t("Could not download the file. Try again.", "تعذر تنزيل الملف. حاول مرة أخرى."));
    }
  }

  return (
    <Modal
      size="sm"
      title={caption}
      open={confirmation === scope}
      onOpenChange={(open) => {
        if (pending) return;
        setConfirmation(open ? scope : "");
        setError("");
      }}
      trigger={
        <Button type="button" variant="outline" size="sm" disabled={count <= 0}>
          <Download aria-hidden />
          {caption}
        </Button>
      }
      description={
        columns
          ? t(
              "Exports all matching pages with the columns shown in this table, in table order.",
              "يصدّر جميع الصفحات المطابقة بالأعمدة الظاهرة في الجدول حسب ترتيبها.",
            )
          : t(
              "This exports matching records across all pages, not just the rows on this page. Only fields you’re authorized to export are included.",
              "يصدّر هذا السجلات المطابقة عبر جميع الصفحات، لا صفوف الصفحة الحالية فقط. يتضمن الملف الحقول المسموح لك بتصديرها فقط.",
            )
      }
      footer={
        <>
          <Button type="button" variant="outline" disabled={pending} onClick={() => setConfirmation("")}>
            {t("Cancel", "إلغاء")}
          </Button>
          <Button
            type="button"
            loading={pending}
            disabled={overLimit || count <= 0 || confirmation !== scope}
            onClick={() => transition(download)}
          >
            {copy("confirm")}
          </Button>
        </>
      }
    >
      <FormField label={copy("format")} className="mb-3">
        <Select
          value={format}
          disabled={pending}
          options={(columns ? (["csv", "xlsx", "pdf"] as const) : (["csv", "xlsx"] as const)).map((value) => ({
            value,
            label: copy(`formats.${value}`),
          }))}
          onChange={(event) => setFormat(event.target.value as ExportFormat)}
        />
      </FormField>
      {columns && skipped > 0 ? <p className="mb-2 text-xs text-muted">{copy("skipped", { count: skipped })}</p> : null}
      {columns ? (
        <p className="mb-2 text-xs text-muted">
          {t("Included columns: ", "الأعمدة المضمّنة: ")}
          {columns.map(({ label }) => label).join(ar ? "، " : ", ")}
        </p>
      ) : null}
      <p className="text-sm">{t("Matching records: " + countLabel, "السجلات المطابقة: " + countLabel)}</p>
      <p className="mt-1 text-xs text-muted">
        {t("Maximum per export: " + limitLabel, "الحد الأقصى لكل عملية تصدير: " + limitLabel)}
      </p>
      <p className="mt-2 text-xs">
        <Link href="/app/exports" className="text-primary hover:underline">
          {copy("history")}
        </Link>
      </p>
      {overLimit ? (
        <p className="text-sm text-danger" role="alert">
          {t("Narrow your filters before exporting.", "ضيّق عوامل التصفية قبل التصدير.")}
        </p>
      ) : null}
      {error ? (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      ) : null}
    </Modal>
  );
}
