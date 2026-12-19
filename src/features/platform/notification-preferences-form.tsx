"use client";

import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { FormField } from "@/components/ui/form-field";
import { Select } from "@/components/ui/select";
import { useAction } from "@/hooks/use-action";
import { markPlatformInboxRead, savePlatformNotificationPreferences } from "./notification-preferences-actions";
import { notificationPreferencesCopy } from "./notification-preferences-copy";
import type { PlatformNotificationSettings } from "./notification-preferences-model";

type Mode = "true" | "false" | "default";
const mode = (value: boolean | null): Mode => (value === null ? "default" : value ? "true" : "false");
const valueOf = (value: Mode) => (value === "default" ? null : value === "true");

export function NotificationDisplayForm({
  settings,
  scope,
}: {
  settings: PlatformNotificationSettings;
  scope: "personal" | "default";
}) {
  const c = notificationPreferencesCopy(useLocale());
  const tc = useTranslations("common");
  const { run, pending } = useAction();
  const defaults = scope === "default";
  const currentRead = mode(defaults ? settings.default_read : settings.personal_read);
  const currentPreview = mode(defaults ? settings.default_preview : settings.personal_preview);
  const [read, setRead] = useState<Mode>(currentRead);
  const [preview, setPreview] = useState<Mode>(currentPreview);
  const options = [
    ...(!defaults ? [{ value: "default", label: c.inherit }] : []),
    { value: "true", label: c.show },
    { value: "false", label: c.hide },
  ];
  return (
    <Card>
      <CardHeader title={defaults ? c.defaults : c.personal} description={defaults ? c.defaultsHelp : c.personalHelp} />
      <CardBody>
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            void run(() =>
              savePlatformNotificationPreferences({ scope, read: valueOf(read), preview: valueOf(preview) }),
            );
          }}
        >
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField label={c.read}>
              <Select
                value={read}
                options={options}
                disabled={pending}
                onChange={(e) => setRead(e.target.value as Mode)}
              />
            </FormField>
            <FormField label={c.preview}>
              <Select
                value={preview}
                options={options}
                disabled={pending}
                onChange={(e) => setPreview(e.target.value as Mode)}
              />
            </FormField>
          </div>
          <Button type="submit" loading={pending} disabled={read === currentRead && preview === currentPreview}>
            {tc("save")}
          </Button>
        </form>
      </CardBody>
    </Card>
  );
}

export function MarkPlatformInboxReadButton({ disabled }: { disabled: boolean }) {
  const t = useTranslations("notifications");
  const { run, pending } = useAction();
  return (
    <Button variant="outline" disabled={disabled} loading={pending} onClick={() => void run(markPlatformInboxRead)}>
      {t("markAllRead")}
    </Button>
  );
}
