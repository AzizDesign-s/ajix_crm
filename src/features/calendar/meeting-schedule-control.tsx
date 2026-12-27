"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { DateTimeInput } from "@/components/ui/input";
import { Modal, ConfirmDialog } from "@/components/ui/overlay";
import { meetingSchedule } from "./meeting-schedule-action";
import { meetingWallInput, type MeetingScheduleResult } from "./meeting-schedule-model";

export function MeetingScheduleControl({
  meeting,
  timezone,
  initial,
}: {
  meeting: string;
  timezone: string;
  initial: MeetingScheduleResult;
}) {
  const t = useTranslations("workspaceMeetingSchedule"),
    tc = useTranslations("common");
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [pending, start] = useTransition();
  const [message, setMessage] = useState<"saved" | "invalid" | "stale" | "unavailable">();
  if (initial.status !== "loaded" || !initial.editable) return null;
  const execute = (operation: "reschedule" | "cancel", data?: FormData) =>
    new Promise<boolean>((resolve) =>
      start(async () => {
        try {
          const r = await meetingSchedule(
            operation === "reschedule"
              ? {
                  operation,
                  meeting,
                  expected: initial.updated_at,
                  start: String(data?.get("start") ?? ""),
                  end: String(data?.get("end") ?? ""),
                }
              : { operation, meeting, expected: initial.updated_at },
          );
          const result = r.status === "loaded" ? "unavailable" : r.status;
          setMessage(result);
          if (result === "saved") {
            setEditing(false);
            router.refresh();
          }
          resolve(result === "saved");
        } catch {
          setMessage("unavailable");
          resolve(false);
        }
      }),
    );
  return (
    <Card className="mt-4 min-w-0">
      <CardHeader title={t("title")} description={t("note", { timezone })} />
      <CardBody className="space-y-2">
        <div className="flex flex-wrap gap-2">
          <Modal
            open={editing}
            onOpenChange={setEditing}
            title={t("reschedule")}
            trigger={
              <Button variant="outline" type="button" disabled={pending}>
                {t("reschedule")}
              </Button>
            }
            footer={
              <>
                <Button variant="outline" onClick={() => setEditing(false)} disabled={pending}>
                  {tc("cancel")}
                </Button>
                <Button form="meeting-schedule-form" type="submit" loading={pending}>
                  {tc("save")}
                </Button>
              </>
            }
          >
            <form
              id="meeting-schedule-form"
              className="space-y-3"
              onSubmit={(e) => {
                e.preventDefault();
                void execute("reschedule", new FormData(e.currentTarget));
              }}
            >
              <label className="block text-sm">
                {t("start")}
                <DateTimeInput
                  name="start"
                  step="1"
                  required
                  defaultValue={meetingWallInput(initial.start_at, timezone)}
                />
              </label>
              <label className="block text-sm">
                {t("end")}
                <DateTimeInput name="end" step="1" required defaultValue={meetingWallInput(initial.end_at, timezone)} />
              </label>
              {message && message !== "saved" ? (
                <p role="alert" className="text-xs text-danger">
                  {t(message)}
                </p>
              ) : null}
            </form>
          </Modal>
          <ConfirmDialog
            title={t("cancelMeeting")}
            body={t("cancelConfirm")}
            confirmLabel={t("cancelMeeting")}
            cancelLabel={tc("cancel")}
            destructive
            trigger={
              <Button variant="danger-outline" type="button" disabled={pending}>
                {t("cancelMeeting")}
              </Button>
            }
            onConfirm={() => execute("cancel")}
          />
        </div>
        {!editing && message ? (
          <p role="status" className="text-sm">
            {t(message)}
          </p>
        ) : null}
      </CardBody>
    </Card>
  );
}
