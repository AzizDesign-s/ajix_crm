"use client";

import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { FormField } from "@/components/ui/form-field";
import { Select } from "@/components/ui/select";
import { useAction } from "@/hooks/use-action";
import { formatOptions, styledLocale, type FormatPreferences } from "@/lib/format-preferences";
import { formatDateTime, formatNumber } from "@/lib/utils";
import { saveDisplayFormats } from "./actions";

/** The styles everyone starts with. A personal choice in My profile still wins. */
export function DisplayFormatsForm({ initial, disabled }: { initial: FormatPreferences; disabled: boolean }) {
  const t = useTranslations("formatPreferences");
  const locale = useLocale();
  const { run, pending } = useAction();
  const [value, setValue] = useState(initial);
  const preview = styledLocale(locale, value);
  return (
    <Card>
      <CardHeader title={t("workspaceTitle")} description={t("workspaceDescription")} />
      <CardBody className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-3">
          <FormField label={t("dateLabel")}>
            <Select
              value={value.date}
              disabled={disabled}
              options={formatOptions.date.map((key) => ({ value: key, label: t(`date.${key}`) }))}
              onChange={(event) => setValue({ ...value, date: event.target.value as FormatPreferences["date"] })}
            />
          </FormField>
          <FormField label={t("timeLabel")}>
            <Select
              value={value.time}
              disabled={disabled}
              options={formatOptions.time.map((key) => ({ value: key, label: t(`time.${key}`) }))}
              onChange={(event) => setValue({ ...value, time: event.target.value as FormatPreferences["time"] })}
            />
          </FormField>
          <FormField label={t("numberLabel")}>
            <Select
              value={value.number}
              disabled={disabled}
              options={formatOptions.number.map((key) => ({ value: key, label: t(`number.${key}`) }))}
              onChange={(event) => setValue({ ...value, number: event.target.value as FormatPreferences["number"] })}
            />
          </FormField>
        </div>
        <p className="text-sm text-muted">
          {t("preview")}{" "}
          <bdi>
            {formatDateTime("2026-03-05T14:30:00Z", preview, "UTC")} · {formatNumber(1234567.5, preview)}
          </bdi>
        </p>
        {disabled ? null : (
          <Button type="button" loading={pending} onClick={() => void run(() => saveDisplayFormats(value))}>
            {t("workspaceSave")}
          </Button>
        )}
      </CardBody>
    </Card>
  );
}
