"use client";

import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { FormField } from "@/components/ui/form-field";
import { DateTimeInput } from "@/components/ui/input";
import { useAction } from "@/hooks/use-action";
import { formatDateTime } from "@/lib/utils";
import { saveTaskReminder } from "./task-reminder-action";
import type { TaskReminder } from "./task-reminder-model";

export function TaskReminderCard({
  task,
  initial,
  timezone,
}: {
  task: string;
  initial: TaskReminder | null;
  timezone: string;
}) {
  const t = useTranslations("taskReminder");
  const locale = useLocale();
  const { run, pending } = useAction();
  const [formKey, setFormKey] = useState(0);
  const save = (at: string | null) =>
    run(
      async () => {
        const result = await saveTaskReminder({ task, at });
        return result.ok ? result : { ...result, error: t(result.code === "invalid_time" ? "invalidTime" : "failed") };
      },
      { successMessage: t(at ? "saved" : "removed"), onSuccess: () => setFormKey((key) => key + 1) },
    );
  return (
    <Card>
      <CardHeader title={t("title")} description={t("description", { timezone })} />
      <CardBody className="space-y-3">
        {!initial ? (
          <p role="status" className="text-sm text-muted">
            {t("unavailable")}
          </p>
        ) : (
          <>
            {initial.at ? (
              <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                <span>
                  {t(initial.sent ? "sentFor" : "setFor", { date: formatDateTime(initial.at, locale, timezone) })}
                </span>
                <Button size="sm" variant="ghost" disabled={pending} onClick={() => void save(null)}>
                  {t("remove")}
                </Button>
              </div>
            ) : (
              <p className="text-sm text-muted">{t("empty")}</p>
            )}
            {initial.open ? (
              <form
                key={formKey}
                className="flex flex-wrap items-end gap-2"
                onSubmit={(event) => {
                  event.preventDefault();
                  void save(String(new FormData(event.currentTarget).get("at") ?? ""));
                }}
              >
                <FormField label={t("time")} required>
                  <DateTimeInput name="at" required />
                </FormField>
                <Button type="submit" size="sm" variant="outline" loading={pending}>
                  {t(initial.at ? "change" : "set")}
                </Button>
              </form>
            ) : null}
          </>
        )}
      </CardBody>
    </Card>
  );
}
