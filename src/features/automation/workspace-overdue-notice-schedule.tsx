"use client";

import { useFormatLocale } from "@/components/format-locale";
import { useActionState } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { formatDateTime } from "@/lib/utils";
import { workspaceOverdueNoticeSchedule } from "./workspace-overdue-notice-schedule-action";

type Result = Awaited<ReturnType<typeof workspaceOverdueNoticeSchedule>>;

export function WorkspaceOverdueNoticeSchedule({
  org,
  id,
  revision,
  timezone,
  initial,
}: {
  org: string;
  id: string;
  revision: number;
  timezone: string;
  initial: Result;
}) {
  const t = useTranslations("automation.overdueNoticeSchedule");
  const formatLocale = useFormatLocale();
  const [state, submit, pending] = useActionState(async (_: Result, form: FormData) => {
    const intent = form.get("enable");
    if (intent !== "yes" && intent !== "no") return workspaceOverdueNoticeSchedule(org, id, revision);
    return workspaceOverdueNoticeSchedule(org, id, revision, intent === "yes");
  }, initial);
  return (
    <Card>
      <CardHeader title={t("title")} description={t("note")} />
      <CardBody className="space-y-3">
        <p role="status" className="text-sm">
          {state.status === "active"
            ? t("active", {
                date: formatDateTime(state.next_at, formatLocale, timezone),
                expires: formatDateTime(state.expires_at, formatLocale, timezone),
              })
            : t(state.status)}
        </p>
        {state.status === "active" || state.status === "off" ? (
          <form action={submit} className="flex flex-wrap items-center gap-2">
            {state.status === "off" ? (
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" required /> {t("confirm")}
              </label>
            ) : null}
            <Button
              size="sm"
              variant="outline"
              type="submit"
              name="enable"
              value={state.status === "active" ? "no" : "yes"}
              loading={pending}
            >
              {t(state.status === "active" ? "disable" : "enable")}
            </Button>
          </form>
        ) : null}
      </CardBody>
    </Card>
  );
}
