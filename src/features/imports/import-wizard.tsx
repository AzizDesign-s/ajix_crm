"use client";

import { CheckCircle2, FileSpreadsheet, UploadCloud } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useState, useTransition, type ReactNode } from "react";
import { toast } from "sonner";
import { StatusBadge } from "@/components/ui/badge";
import { Falcon } from "@/components/motion/falcon";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/controls";
import { Alert } from "@/components/ui/feedback";
import { IMPORT_FIELDS, skippedColumns, type ImportEntity, type ImportField } from "@/lib/import";
import { toCsv } from "@/lib/csv";
import { cn } from "@/lib/utils";
import { previewImport, runImport, validateImport } from "./actions";

type Preview = {
  headers: string[];
  total: number;
  sample: Record<string, string>[];
  mapping: Record<string, string>;
  fields: ImportField[];
};
type Validation = {
  jobId: string;
  total_rows: number;
  valid_rows: number;
  invalid_rows: number;
  duplicate_rows: number;
  preview: { row_number: number; data: Record<string, unknown>; errors: string[]; status: string }[];
};

export function ImportWizard({
  entity,
  doneHref,
  history,
}: {
  entity: ImportEntity;
  doneHref: string;
  history?: ReactNode;
}) {
  const t = useTranslations("imports");
  const tc = useTranslations("common");
  const locale = useLocale();
  const router = useRouter();
  const [step, setStep] = useState(1);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [mapping, setMapping] = useState<Record<string, string>>({});
  const [validation, setValidation] = useState<Validation | null>(null);
  const [includeDuplicates, setIncludeDuplicates] = useState(false);
  const [result, setResult] = useState<{ imported: number; failed: number } | null>(null);
  const [pending, start] = useTransition();
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);

  const skipped = preview ? skippedColumns(preview.headers, mapping) : [];
  const skippedNote = skipped.length ? (
    <Alert tone="warning" title={t("columnsSkipped", { count: skipped.length })}>
      <bdi>{skipped.join(", ")}</bdi>
      {step === 2 ? <span className="block">{t("columnsSkippedHelp")}</span> : null}
    </Alert>
  ) : null;

  const steps = [t("step1"), t("step2"), t("step3")];

  const onFile = (f: File | null) => {
    if (!f) return;
    setFile(f);
    start(async () => {
      const form = new FormData();
      form.set("entity", entity);
      form.set("file", f);
      const r = await previewImport(form);
      if (!r.ok) return void toast.error(r.error);
      setPreview(r.data);
      setMapping(r.data.mapping);
      setStep(2);
    });
  };

  const validate = () =>
    start(async () => {
      if (!file) return;
      const form = new FormData();
      form.set("entity", entity);
      form.set("file", file);
      form.set("mapping", JSON.stringify(mapping));
      const r = await validateImport(form);
      if (!r.ok) return void toast.error(r.error);
      setValidation(r.data);
      setStep(3);
    });

  const execute = (retry = false) =>
    start(async () => {
      if (!validation) return;
      const planned = validation.valid_rows + (includeDuplicates ? validation.duplicate_rows : 0);
      const total = retry ? (result?.failed ?? 0) : planned;
      const imported = retry ? (result?.imported ?? 0) : 0;
      setProgress({ done: 0, total });
      let checking = false;
      // A normal request, because server actions run one at a time and would wait for the import itself.
      const timer = window.setInterval(async () => {
        if (checking) return;
        checking = true;
        try {
          const response = await fetch(`/api/imports/${validation.jobId}/progress`, { cache: "no-store" });
          const counts = response.ok ? ((await response.json()) as { imported: number; failed: number }) : null;
          if (counts)
            setProgress({
              done: Math.min(total, Math.max(0, counts.imported - imported + (retry ? 0 : counts.failed))),
              total,
            });
        } catch {
          // The import carries on; only this progress reading is skipped.
        } finally {
          checking = false;
        }
      }, 1500);
      const r = await runImport(validation.jobId, includeDuplicates, retry).finally(() => {
        window.clearInterval(timer);
        setProgress(null);
      });
      if (!r.ok) return void toast.error(r.error);
      setResult((prev) =>
        retry && prev ? { imported: prev.imported + r.data.imported, failed: r.data.failed } : r.data,
      );
      toast.success(t("completed", { imported: r.data.imported, failed: r.data.failed }));
      router.refresh();
    });

  return (
    <div className="space-y-4">
      <ol className="flex flex-wrap items-center gap-2 text-sm" aria-label={t("progress")}>
        {steps.map((label, i) => (
          <li key={label} className="flex items-center gap-2">
            <span
              className={cn(
                "flex size-6 items-center justify-center rounded-full text-xs font-semibold",
                step > i + 1
                  ? "bg-success text-white"
                  : step === i + 1
                    ? "bg-primary text-primary-foreground"
                    : "bg-surface-muted text-muted",
              )}
              aria-current={step === i + 1 ? "step" : undefined}
            >
              {i + 1}
            </span>
            <span className={step === i + 1 ? "font-medium" : "text-muted max-sm:sr-only"}>{label}</span>
            {i < steps.length - 1 ? <span className="h-px w-6 bg-border sm:mx-1 sm:w-8" aria-hidden /> : null}
          </li>
        ))}
      </ol>

      {step === 1 ? (
        <>
          <Card>
            <CardBody>
              <div className="mb-4 flex flex-wrap items-center gap-3">
                <Button size="sm" variant="outline" asChild>
                  <a
                    download={`ajix-${entity}-template.csv`}
                    href={`data:text/csv;charset=utf-8,${encodeURIComponent(
                      toCsv(
                        IMPORT_FIELDS[entity].map(({ key }) => ({ key, label: key })),
                        [],
                      ),
                    )}`}
                  >
                    {t("template")}
                  </a>
                </Button>
                <span className="text-xs text-muted">{t("templateHelp")}</span>
                {entity === "deal" ? <p className="w-full text-xs text-muted">{t("dealHelp")}</p> : null}
              </div>
              <label
                className="flex cursor-pointer flex-col items-center justify-center gap-3 rounded-xl border-2 border-dashed border-border-strong px-6 py-14 text-center hover:border-primary hover:bg-primary-soft/30"
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  onFile(e.dataTransfer.files?.[0] ?? null);
                }}
              >
                <UploadCloud className="size-10 text-primary" />
                <span className="text-sm font-medium">{t("step1")}</span>
                <span className="text-xs text-muted">{t("dropHint")}</span>
                <input
                  type="file"
                  accept=".csv,.xlsx"
                  className="sr-only"
                  onChange={(e) => onFile(e.target.files?.[0] ?? null)}
                  disabled={pending}
                />
                {pending ? <span className="text-xs text-primary">{tc("loading")}</span> : null}
              </label>
            </CardBody>
          </Card>
          {history}
        </>
      ) : null}

      {step === 2 && preview ? (
        <Card>
          <CardHeader
            title={t("step2")}
            description={`${file?.name} · ${preview.total}`}
            actions={<FileSpreadsheet className="size-5 text-muted" />}
          />
          {skippedNote ? <CardBody>{skippedNote}</CardBody> : null}
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-surface-muted/60 text-xs text-muted">
                <tr>
                  <th scope="col" className="px-4 py-2 text-start font-medium">
                    {t("column")}
                  </th>
                  <th scope="col" className="px-4 py-2 text-start font-medium">
                    {tc("preview")}
                  </th>
                  <th scope="col" className="px-4 py-2 text-start font-medium">
                    {t("field")}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {preview.headers.map((h) => (
                  <tr key={h}>
                    <td className="px-4 py-2 font-medium">{h}</td>
                    <td className="max-w-56 truncate px-4 py-2 text-muted">
                      {preview.sample
                        .map((r) => r[h])
                        .filter(Boolean)
                        .slice(0, 2)
                        .join(", ")}
                    </td>
                    <td className="px-4 py-2">
                      <select
                        className="h-8 w-52 rounded-md border border-field bg-surface px-2 text-sm"
                        value={mapping[h] ?? ""}
                        onChange={(e) => setMapping((m) => ({ ...m, [h]: e.target.value }))}
                        aria-label={`${t("field")}: ${h}`}
                      >
                        <option value="">{t("skip")}</option>
                        {preview.fields.map((f) => (
                          <option
                            key={f.key}
                            value={f.key}
                            disabled={Object.entries(mapping).some(([col, v]) => v === f.key && col !== h)}
                          >
                            {f.label}
                            {f.required ? " *" : ""}
                          </option>
                        ))}
                      </select>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="flex justify-between gap-2 border-t border-border px-5 py-3">
            <Button variant="outline" onClick={() => setStep(1)}>
              {tc("back")}
            </Button>
            <Button onClick={validate} loading={pending}>
              {tc("continue")}
            </Button>
          </div>
        </Card>
      ) : null}

      {step === 3 && validation ? (
        <Card>
          <CardHeader title={t("step3")} />
          <CardBody className="space-y-4">
            {skippedNote}
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="rounded-lg border border-border p-3">
                <p className="text-xs text-muted">{t("valid")}</p>
                <p className="tabular text-xl font-semibold text-success">{validation.valid_rows}</p>
              </div>
              <div className="rounded-lg border border-border p-3">
                <p className="text-xs text-muted">{t("duplicate")}</p>
                <p className="tabular text-xl font-semibold text-warning">{validation.duplicate_rows}</p>
              </div>
              <div className="rounded-lg border border-border p-3">
                <p className="text-xs text-muted">{t("invalid")}</p>
                <p className="tabular text-xl font-semibold text-danger">{validation.invalid_rows}</p>
              </div>
            </div>
            {validation.duplicate_rows > 0 ? (
              <Checkbox
                label={t("skipDuplicates")}
                checked={!includeDuplicates}
                onCheckedChange={(v) => setIncludeDuplicates(!v)}
              />
            ) : null}
            <div className="max-h-80 overflow-auto rounded-lg border border-border">
              <table className="w-full text-xs">
                <thead className="sticky top-0 bg-surface-muted text-muted">
                  <tr>
                    <th scope="col" className="px-3 py-2 text-start">
                      #
                    </th>
                    <th scope="col" className="px-3 py-2 text-start">
                      {tc("status")}
                    </th>
                    <th scope="col" className="px-3 py-2 text-start">
                      {tc("details")}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {validation.preview.map((r) => (
                    <tr key={r.row_number}>
                      <td className="tabular px-3 py-1.5">{r.row_number}</td>
                      <td className="px-3 py-1.5">
                        <StatusBadge
                          status={r.status === "valid" ? "succeeded" : r.status === "invalid" ? "failed" : "pending"}
                          label={t(r.status as "valid")}
                        />
                      </td>
                      <td className="px-3 py-1.5">
                        {r.errors.length ? (
                          <span className="text-danger">{r.errors.join("; ")}</span>
                        ) : (
                          Object.values(r.data).slice(0, 4).join(" · ")
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {progress ? (
              <div className="space-y-1">
                <progress
                  className="h-2 w-full"
                  max={Math.max(progress.total, 1)}
                  value={progress.done}
                  aria-label={t("runProgress")}
                />
                <p className="text-xs text-muted">{t("runCount", { done: progress.done, total: progress.total })}</p>
              </div>
            ) : null}
            {result?.imported && !result.failed ? <Falcon mood="done" className="mx-auto" /> : null}
            {result ? (
              <Alert
                tone={result.failed ? "warning" : "success"}
                title={t("completed", { imported: result.imported, failed: result.failed })}
              >
                <span className="flex flex-wrap gap-3">
                  <a
                    className="text-primary hover:underline"
                    href={`/api/imports/${validation.jobId}/errors?locale=${locale}`}
                  >
                    {t("downloadErrors")}
                  </a>
                  {result.failed > 0 ? (
                    <button type="button" className="text-primary hover:underline" onClick={() => execute(true)}>
                      {t("retryFailed")}
                    </button>
                  ) : null}
                </span>
              </Alert>
            ) : null}
          </CardBody>
          <div className="flex justify-between gap-2 border-t border-border px-5 py-3">
            <Button variant="outline" onClick={() => setStep(2)} disabled={Boolean(result)}>
              {tc("back")}
            </Button>
            {result ? (
              <Button onClick={() => router.push(`/${locale}${doneHref}`)}>
                <CheckCircle2 />
                {tc("close")}
              </Button>
            ) : (
              <Button
                onClick={() => execute(false)}
                loading={pending}
                disabled={validation.valid_rows + (includeDuplicates ? validation.duplicate_rows : 0) === 0}
              >
                {t("importValid", {
                  count: validation.valid_rows + (includeDuplicates ? validation.duplicate_rows : 0),
                })}
              </Button>
            )}
          </div>
        </Card>
      ) : null}
    </div>
  );
}
