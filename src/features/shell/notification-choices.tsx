"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { useAction } from "@/hooks/use-action";
import { saveNotificationChoices } from "./notification-choices-action";
import { mutableCategories, type MutableCategory } from "./notification-choices-model";

export function NotificationChoices({ org, muted }: { org: string; muted: MutableCategory[] }) {
  const t = useTranslations("workspaceNotifications");
  const tc = useTranslations("common");
  const [off, setOff] = useState(muted);
  const { run, pending } = useAction();
  return (
    <Card>
      <CardHeader title={t("choicesTitle")} description={t("choicesNote")} />
      <CardBody>
        <form
          className="space-y-3"
          onSubmit={(event) => {
            event.preventDefault();
            void run(() => saveNotificationChoices({ org, muted: off }));
          }}
        >
          <fieldset className="flex flex-wrap gap-x-5 gap-y-2" disabled={pending}>
            <legend className="sr-only">{t("choicesTitle")}</legend>
            {mutableCategories.map((category) => (
              <label key={category} className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={!off.includes(category)}
                  onChange={(event) =>
                    setOff(event.target.checked ? off.filter((c) => c !== category) : [...off, category])
                  }
                />
                {t(category)}
              </label>
            ))}
          </fieldset>
          <Button size="sm" type="submit" loading={pending}>
            {tc("save")}
          </Button>
        </form>
      </CardBody>
    </Card>
  );
}
