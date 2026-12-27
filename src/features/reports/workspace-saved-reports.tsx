"use client";

import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAction } from "@/hooks/use-action";
import { Link } from "@/i18n/navigation";
import { changeWorkspaceSavedReport } from "./workspace-saved-report-actions";
import { savedCustomReportHref } from "./workspace-report-range-model";
import { savedReportHref } from "./workspace-saved-report-model";

export function WorkspaceSavedReports({
  report,
  days,
  views,
  customDates,
  customAvailable,
  availableKinds,
  available,
}: {
  report: string;
  days: number | null;
  views: {
    id: string;
    name: string;
    report_kind: string;
    range_days: number | null;
    range_start?: string | null;
    range_end?: string | null;
  }[];
  customDates?: { from: string; to: string };
  customAvailable: boolean;
  availableKinds: string[];
  available: boolean;
}) {
  const ar = useLocale() === "ar";
  const t = useTranslations("workspaceSavedReports");
  const tc = useTranslations("common");
  const [name, setName] = useState("");
  const { run, pending } = useAction();
  const canSaveDates =
    customDates && customAvailable && savedCustomReportHref(report, customDates.from, customDates.to);
  return (
    <section className="space-y-2">
      <h2 className="text-sm font-medium">{t("title")}</h2>
      <p className="text-xs text-muted">{t("help")}</p>
      {!available ? (
        <p role="status" className="text-xs text-muted">
          {t("unavailable")}
        </p>
      ) : (
        <>
          {views.length === 0 ? <p className="text-xs text-muted">{t("empty")}</p> : null}
          <ul className="flex flex-wrap gap-2">
            {views.map((view) => {
              const href =
                availableKinds.includes(view.report_kind) &&
                (view.range_days === null
                  ? savedCustomReportHref(view.report_kind, view.range_start, view.range_end)
                  : savedReportHref(view.report_kind, view.range_days));
              return (
                <li
                  key={view.id}
                  className="inline-flex items-center gap-2 rounded-md border border-border px-2 py-1 text-xs"
                >
                  {href ? (
                    <Link href={href} className="hover:underline">
                      {view.name}
                      {view.range_days === null ? (
                        <span className="ms-1 text-muted">
                          <bdi>
                            {view.range_start} – {view.range_end}
                          </bdi>
                        </span>
                      ) : null}
                    </Link>
                  ) : (
                    <span>
                      {view.name} · {t("restricted")}
                    </span>
                  )}
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    disabled={pending}
                    aria-label={t("deleteName", { name: view.name })}
                    onClick={() => void run(() => changeWorkspaceSavedReport({ action: "delete", id: view.id }))}
                  >
                    {t("remove")}
                  </Button>
                </li>
              );
            })}
          </ul>
          {days === null && !canSaveDates ? (
            customDates ? (
              <p className="text-xs text-muted">
                {ar ? "حفظ التواريخ المخصصة غير متاح حالياً." : "Saving custom dates is currently unavailable."}
              </p>
            ) : null
          ) : views.length >= 10 ? (
            <p className="text-xs text-muted">{t("limit")}</p>
          ) : availableKinds.includes(report) ? (
            <form
              className="flex flex-wrap items-center gap-2"
              onSubmit={(event) => {
                event.preventDefault();
                const input =
                  days !== null
                    ? { action: "save", name, report, days }
                    : canSaveDates && customDates
                      ? { action: "saveCustom", name, report, ...customDates }
                      : null;
                if (input) void run(() => changeWorkspaceSavedReport(input), { onSuccess: () => setName("") });
              }}
            >
              <Input
                className="w-48"
                value={name}
                onChange={(e) => setName(e.target.value)}
                maxLength={50}
                required
                aria-label={tc("name")}
                placeholder={tc("name")}
              />
              <Button type="submit" size="sm" variant="outline" loading={pending} disabled={!name.trim()}>
                {t("save")}
              </Button>
            </form>
          ) : null}
        </>
      )}
    </section>
  );
}
