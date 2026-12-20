"use client";

import { useEffect, useState, useTransition } from "react";
import { Button, buttonClass } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Link } from "@/i18n/navigation";
import { syncAnalyticsSavedReports } from "./analytics-saved-report-actions";
import {
  savedAnalyticsDefinition,
  savedAnalyticsReport,
  savedAnalyticsReportPath,
  type SavedAnalyticsReport,
} from "./analytics-saved-report-model";

export function AnalyticsSavedReports({
  locale,
  current,
}: {
  locale: string;
  current?: { from: string; through: string; currency: string; metrics: readonly string[] };
}) {
  const [result, setResult] = useState<Awaited<ReturnType<typeof syncAnalyticsSavedReports>>>();
  const [label, setLabel] = useState("");
  const [notice, setNotice] = useState("");
  const [pending, begin] = useTransition();
  useEffect(() => {
    let active = true;
    void syncAnalyticsSavedReports().then(
      (value) => {
        if (active) setResult(value);
      },
      () => {
        if (active) setResult({ state: "error" });
      },
    );
    return () => {
      active = false;
    };
  }, []);
  const c =
    locale === "ar"
      ? {
          title: "التقارير المحفوظة",
          hint: "احفظ حتى خمسة إعدادات للتقارير خاصة بحسابك. لا يتم تخزين النتائج أو إرسالها.",
          empty: "لا توجد تقارير محفوظة.",
          unavailable: "تعذّر تحميل التقارير المحفوظة.",
          missing: "لم يتم إعداد حفظ التقارير بعد.",
          loading: "جارٍ التحميل…",
          name: "اسم التقرير",
          save: "حفظ التقرير الحالي",
          remove: "إزالة",
          saved: "تم تحديث التقارير المحفوظة.",
          failed: "تعذّر حفظ التغييرات.",
          conflict: "تغيّرت التقارير في جلسة أخرى. تم تحديث القائمة.",
          limit: "احذف تقريرًا محفوظًا أولًا لإضافة تقرير جديد.",
        }
      : {
          title: "Saved reports",
          hint: "Keep up to five private report definitions. Results are neither stored nor sent.",
          empty: "No saved reports.",
          unavailable: "Couldn't load saved reports.",
          missing: "Saved reports are not configured yet.",
          loading: "Loading saved reports…",
          name: "Report name",
          save: "Save current report",
          remove: "Remove",
          saved: "Saved reports updated.",
          failed: "Couldn't save changes.",
          conflict: "Reports changed in another session. The list has been refreshed.",
          limit: "Remove a saved report before adding another.",
        };

  const state = result?.state === "ready" ? result.data : undefined;
  const parsed = savedAnalyticsDefinition.safeParse(current);
  const saveReport = savedAnalyticsReport.safeParse({ name: label, definition: current });
  const canAdd = Boolean(
    state && (state.reports.length < 5 || state.reports.some((item) => item.name === label.trim())),
  );
  function write(reports: SavedAnalyticsReport[]) {
    if (!state || pending) return;
    setNotice("");
    begin(async () => {
      try {
        const changed = await syncAnalyticsSavedReports({ revision: state.revision, reports });
        if (changed.state === "conflict") {
          setResult(await syncAnalyticsSavedReports());
          setNotice(c.conflict);
        } else if (changed.state === "ready") {
          setResult(changed);
          setLabel("");
          setNotice(c.saved);
        } else setNotice(c.failed);
      } catch {
        setNotice(c.failed);
      }
    });
  }

  return (
    <Card>
      <CardHeader title={c.title} description={c.hint} />
      <CardBody className="space-y-3">
        {!state ? (
          <p role="status" className="text-sm text-muted">
            {result?.state === "unconfigured" ? c.missing : result ? c.unavailable : c.loading}
          </p>
        ) : (
          <>
            {state.reports.length ? (
              <ul className="flex flex-wrap gap-2">
                {state.reports.map((report) => (
                  <li key={report.name} className="flex items-center gap-1">
                    <Link href={savedAnalyticsReportPath(report.definition)} className={buttonClass("outline", "sm")}>
                      {report.name}
                    </Link>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      disabled={pending}
                      aria-label={c.remove + " " + report.name}
                      onClick={() => write(state.reports.filter((item) => item.name !== report.name))}
                    >
                      {c.remove}
                    </Button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted">{c.empty}</p>
            )}
            {parsed.success ? (
              <form
                className="flex max-w-lg flex-wrap items-center gap-2"
                onSubmit={(event) => {
                  event.preventDefault();
                  if (!canAdd || !saveReport.success) return;
                  write([saveReport.data, ...state.reports.filter((item) => item.name !== saveReport.data.name)]);
                }}
              >
                <Input
                  value={label}
                  onChange={(event) => setLabel(event.target.value)}
                  maxLength={40}
                  aria-label={c.name}
                  placeholder={c.name}
                  className="max-w-56"
                />
                <Button type="submit" size="sm" variant="outline" disabled={!saveReport.success || !canAdd || pending}>
                  {c.save}
                </Button>
              </form>
            ) : null}
            {parsed.success && !canAdd ? <p className="text-xs text-muted">{c.limit}</p> : null}
            {notice ? (
              <p role="status" className="text-xs text-muted">
                {notice}
              </p>
            ) : null}
          </>
        )}
      </CardBody>
    </Card>
  );
}
