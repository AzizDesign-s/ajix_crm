"use client";

import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { FormField } from "@/components/ui/form-field";
import { ConfirmDialog } from "@/components/ui/overlay";
import { Select } from "@/components/ui/select";
import { useRouter } from "@/i18n/navigation";
import {
  formatCookie,
  formatOptions,
  mergeFormats,
  serializeFormats,
  styledLocale,
  type FormatPreferences,
} from "@/lib/format-preferences";
import { isResettablePreference } from "@/lib/browser-preference-reset";
import { formatDateTime, formatNumber } from "@/lib/utils";

const writeCookie = (value: string, age: number) => {
  document.cookie = `${formatCookie}=${value}; path=/; max-age=${age}; samesite=lax${location.protocol === "https:" ? "; secure" : ""}`;
};

export function FormatPreferencesForm({
  saved,
  workspace,
}: {
  saved: FormatPreferences;
  /** What "Workspace setting" means here. */
  workspace: FormatPreferences;
}) {
  const t = useTranslations("formatPreferences");
  const tc = useTranslations("common");
  const locale = useLocale();
  const router = useRouter();
  const [value, setValue] = useState(saved);
  const preview = styledLocale(locale, mergeFormats(value, workspace));
  function change(next: FormatPreferences) {
    setValue(next);
    writeCookie(serializeFormats(next), 31_536_000);
    router.refresh();
  }
  function reset() {
    try {
      for (const key of Object.keys(localStorage)) if (isResettablePreference(key)) localStorage.removeItem(key);
    } catch {
      // Storage can be blocked; the cookie below is still cleared.
    }
    writeCookie("", 0);
    window.location.reload();
  }
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card>
        <CardHeader title={t("title")} description={t("description")} />
        <CardBody className="space-y-5">
          <FormField label={t("dateLabel")}>
            <Select
              value={value.date}
              options={formatOptions.date.map((key) => ({
                value: key,
                label: key === "auto" ? t("followWorkspace") : t(`date.${key}`),
              }))}
              onChange={(event) => change({ ...value, date: event.target.value as FormatPreferences["date"] })}
            />
          </FormField>
          <FormField label={t("timeLabel")}>
            <Select
              value={value.time}
              options={formatOptions.time.map((key) => ({
                value: key,
                label: key === "auto" ? t("followWorkspace") : t(`time.${key}`),
              }))}
              onChange={(event) => change({ ...value, time: event.target.value as FormatPreferences["time"] })}
            />
          </FormField>
          <FormField label={t("numberLabel")}>
            <Select
              value={value.number}
              options={formatOptions.number.map((key) => ({
                value: key,
                label: key === "auto" ? t("followWorkspace") : t(`number.${key}`),
              }))}
              onChange={(event) => change({ ...value, number: event.target.value as FormatPreferences["number"] })}
            />
          </FormField>
          <p className="text-sm text-muted">
            {t("preview")}{" "}
            <bdi>
              {formatDateTime("2026-03-05T14:30:00Z", preview, "UTC")} · {formatNumber(1234567.5, preview)}
            </bdi>
          </p>
        </CardBody>
      </Card>
      <Card>
        <CardHeader title={t("resetTitle")} description={t("resetHint")} />
        <CardBody>
          <ConfirmDialog
            title={t("resetConfirm")}
            body={t("resetBody")}
            confirmLabel={t("resetAction")}
            cancelLabel={tc("cancel")}
            trigger={
              <Button type="button" variant="outline" size="sm">
                {t("resetAction")}
              </Button>
            }
            onConfirm={reset}
          />
        </CardBody>
      </Card>
    </div>
  );
}
