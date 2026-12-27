"use client";

import { useFormatLocale } from "@/components/format-locale";
import { useActionState, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { Link } from "@/i18n/navigation";
import { formatDateTime } from "@/lib/utils";
import {
  previewWorkspaceScheduleTargets,
  readWorkspaceScheduleDraft,
  saveWorkspaceScheduleDraft,
} from "./workspace-schedule-draft-action";

export function WorkspaceScheduleDraft({
  org,
  id,
  initial,
}: {
  org: string;
  id: string;
  initial: Awaited<ReturnType<typeof readWorkspaceScheduleDraft>>;
}) {
  const t = useTranslations("automation.scheduleDraft");
  const locale = useLocale();
  const formatLocale = useFormatLocale();
  const [state, submit, pending] = useActionState(saveWorkspaceScheduleDraft.bind(null, org, id), initial);
  const [cadence, setCadence] = useState("daily");
  return (
    <Card>
      <CardHeader title={t("title")} description={t("note")} />
      <CardBody>
        <p className="mb-3 text-sm text-muted" role="status">
          {state.status === "draft" && "timezone" in state && state.timezone ? (
            <>
              {t("candidate", { revision: state.revision ?? 1, timezone: state.timezone })}{" "}
              {state.next_candidate ? (
                <time dateTime={state.next_candidate}>
                  {formatDateTime(state.next_candidate, formatLocale, state.timezone)}
                </time>
              ) : (
                "—"
              )}
            </>
          ) : (
            t(state.status === "draft" ? "unavailable" : state.status)
          )}
        </p>
        {state.status !== "unsupported" && state.status !== "unavailable" && state.status !== "limit" ? (
          <form action={submit} className="flex flex-wrap items-end gap-3">
            <FormField label={t("cadence")}>
              <select
                name="cadence"
                className="rounded-md border border-border bg-surface p-2"
                value={cadence}
                onChange={(e) => setCadence(e.target.value)}
              >
                <option value="daily">{t("daily")}</option>
                <option value="weekly">{t("weekly")}</option>
              </select>
            </FormField>
            {cadence === "weekly" ? (
              <FormField label={t("weekday")}>
                <select name="weekday" className="rounded-md border border-border bg-surface p-2">
                  {Array.from({ length: 7 }, (_, i) => (
                    <option key={i} value={i + 1}>
                      {new Intl.DateTimeFormat(locale, { weekday: "long", timeZone: "UTC" }).format(
                        new Date(Date.UTC(2024, 0, 1 + i)),
                      )}
                    </option>
                  ))}
                </select>
              </FormField>
            ) : null}
            <FormField label={t("wall")}>
              <Input type="time" name="wall" required />
            </FormField>
            <Button type="submit" loading={pending}>
              {t("save")}
            </Button>
          </form>
        ) : null}
        {state.status === "draft" && "revision" in state && state.revision && state.timezone ? (
          <TargetPreview key={state.revision} org={org} id={id} revision={state.revision} timezone={state.timezone} />
        ) : null}
      </CardBody>
    </Card>
  );
}

function TargetPreview({
  org,
  id,
  revision,
  timezone,
}: {
  org: string;
  id: string;
  revision: number;
  timezone: string;
}) {
  const formatLocale = useFormatLocale();
  const t = useTranslations("automation.scheduleDraft");
  const [state, submit, pending] = useActionState(async () => previewWorkspaceScheduleTargets(org, id, revision), null);
  return (
    <div className="mt-4 space-y-2 border-t border-border pt-4">
      <p className="text-sm text-muted">{t("previewNote")}</p>
      <form action={submit}>
        <Button type="submit" loading={pending}>
          {t("previewTargets")}
        </Button>
      </form>
      {state ? (
        <div role="status">
          {state.status === "preview" ? (
            state.targets.length ? (
              <ul className="divide-y divide-border">
                {state.targets.map(({ id, subject, due_at }) => (
                  <li key={id} className="flex flex-wrap justify-between gap-2 py-2 text-sm">
                    <Link className="text-primary hover:underline" href={`/app/activities/${id}`}>
                      {subject}
                    </Link>
                    <time dateTime={due_at}>{formatDateTime(due_at, formatLocale, timezone)}</time>
                  </li>
                ))}
              </ul>
            ) : (
              t("noPreviewTargets")
            )
          ) : (
            t(state.status === "unsupported" ? "unsupportedPreview" : state.status)
          )}
        </div>
      ) : null}
    </div>
  );
}
