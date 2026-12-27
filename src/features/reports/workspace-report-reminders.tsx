"use client";

import { BellRing } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { useAction } from "@/hooks/use-action";
import { Link } from "@/i18n/navigation";
import { formatDate } from "@/lib/utils";
import { changeReportReminder } from "./workspace-report-reminder-action";
import { readReportReminders, reminderFrequencies, reminderLimit } from "./workspace-report-reminder-model";
import { savedReportHref } from "./workspace-saved-report-model";

/** Scheduled in-app notices that open the live report. Nothing is emailed and no figures are stored. */
export function WorkspaceReportReminders({
  report,
  days,
  reminders,
  availableKinds,
}: {
  report: string;
  days: number | null;
  reminders: unknown;
  availableKinds: string[];
}) {
  const t = useTranslations("reportReminders");
  const tr = useTranslations("reports");
  const locale = useLocale();
  const { run, pending } = useAction();
  const [frequency, setFrequency] = useState<string>("weekly");
  const rows = readReportReminders(reminders);
  if (!rows) return null;
  const existing = rows.find((row) => row.report === report && row.days === days);
  return (
    <section className="space-y-2">
      <h2 className="text-sm font-medium">{t("title")}</h2>
      <p className="text-xs text-muted">{t("help")}</p>
      {rows.length ? (
        <ul className="flex flex-wrap gap-2">
          {rows.map((row) => {
            const href = availableKinds.includes(row.report) ? savedReportHref(row.report, row.days) : null;
            const name = tr.has(row.report) ? tr(row.report as "pipeline") : row.report;
            return (
              <li
                key={row.id}
                className="inline-flex flex-wrap items-center gap-2 rounded-md border border-border px-2 py-1 text-xs"
              >
                {href ? (
                  <Link href={href} className="font-medium hover:underline">
                    {name}
                  </Link>
                ) : (
                  <span>{name}</span>
                )}
                <span className="text-muted">
                  {t("detail", {
                    days: row.days,
                    frequency: t(`frequency.${row.frequency}`),
                    date: formatDate(row.next_on, locale),
                  })}
                </span>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  disabled={pending}
                  aria-label={t("removeName", { name })}
                  onClick={() => void run(() => changeReportReminder({ action: "remove", id: row.id }))}
                >
                  {t("remove")}
                </Button>
              </li>
            );
          })}
        </ul>
      ) : null}
      {days === null ? (
        <p className="text-xs text-muted">{t("rollingOnly")}</p>
      ) : rows.length >= reminderLimit && !existing ? (
        <p className="text-xs text-muted">{t("limit")}</p>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          <Select
            className="w-40"
            aria-label={t("how")}
            value={frequency}
            onChange={(event) => setFrequency(event.target.value)}
            options={reminderFrequencies.map((value) => ({ value, label: t(`frequency.${value}`) }))}
          />
          <Button
            type="button"
            size="sm"
            variant="outline"
            loading={pending}
            onClick={() => void run(() => changeReportReminder({ action: "add", report, days, frequency }))}
          >
            <BellRing aria-hidden />
            {t(existing ? "update" : "add")}
          </Button>
        </div>
      )}
    </section>
  );
}
