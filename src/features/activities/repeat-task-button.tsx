"use client";

import { Repeat2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useActionState, useId } from "react";
import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { DateTimeInput } from "@/components/ui/input";
import { Modal } from "@/components/ui/overlay";
import { repeatWorkspaceTask } from "./repeat-task-action";

export function RepeatTaskButton({
  id,
  organizationId,
  timezone,
}: {
  id: string;
  organizationId: string;
  timezone: string;
}) {
  const t = useTranslations("activities.repeatTask");
  const tc = useTranslations("activities");
  const formId = useId();
  const [state, action, pending] = useActionState(repeatWorkspaceTask.bind(null, organizationId, id), "");
  const finished = state === "created" || state === "already_created";
  return (
    <Modal
      title={t("title")}
      description={t("description")}
      trigger={
        <Button type="button" size="icon-sm" variant="ghost" className="size-10" aria-label={t("title")}>
          <Repeat2 aria-hidden />
        </Button>
      }
      footer={
        finished ? null : (
          <Button type="submit" form={formId} loading={pending}>
            {t("confirm")}
          </Button>
        )
      }
    >
      {finished ? (
        <p role="status">{t(state)}</p>
      ) : (
        <form action={action} id={formId} className="space-y-2">
          <FormField
            label={tc("dueAt")}
            required
            hint={timezone}
            error={state === "invalid" ? t("invalid") : undefined}
          >
            <DateTimeInput name="due" required />
          </FormField>
          {state === "failed" ? (
            <p role="alert" className="text-sm text-danger">
              {t("failed")}
            </p>
          ) : null}
        </form>
      )}
    </Modal>
  );
}
