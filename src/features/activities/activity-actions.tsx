"use client";

import { CalendarClock, CheckCircle2, Circle, Pencil, RotateCcw } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { DateTimeInput, Input, Textarea } from "@/components/ui/input";
import { Modal } from "@/components/ui/overlay";
import { Select } from "@/components/ui/select";
import { LEAD_PRIORITIES } from "@/config/site";
import { calendarAddDays, calendarDay, calendarWallTime } from "@/features/calendar/calendar-time";
import { meetingWallInput } from "@/features/calendar/meeting-schedule-model";
import { editActivity, setActivityStatus } from "@/features/records/actions";
import { useAction } from "@/hooks/use-action";

export type ActivityEditField = "subject" | "description" | "priority" | "due_at";
type Editable = {
  id: string;
  type?: string;
  status?: string;
  subject?: string;
  description?: string | null;
  priority?: string;
  due_at?: string | null;
  updated_at?: string;
};

/** Finish, move or correct an activity from its own page. A meeting is moved by its own schedule card. */
export function ActivityActions({
  activity,
  fields,
  timezone,
}: {
  activity: Editable;
  /** What this person may both see and change. */
  fields: ActivityEditField[];
  timezone: string;
}) {
  const t = useTranslations("activityActions");
  const tc = useTranslations("common");
  const ta = useTranslations("activities");
  const tp = useTranslations("priority");
  const calendar = useTranslations("calendar");
  const { run, pending } = useAction();
  const [open, setOpen] = useState<"edit" | "due" | null>(null);
  const [due, setDue] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const closed = activity.status === "completed" || activity.status === "cancelled";
  const dated = activity.type !== "meeting" && fields.includes("due_at");
  const shown = open === "due" ? (["due_at"] as const) : fields.filter((field) => field !== "due_at" || dated);
  const start = (what: "edit" | "due") => {
    setErrors({});
    setDue(meetingWallInput(activity.due_at ?? null, timezone).slice(0, 16));
    setOpen(what);
  };
  const jump = (days: number) =>
    setDue(calendarAddDays(calendarDay(new Date(), timezone), days) + "T" + (due.slice(11) || "09:00"));

  return (
    <>
      {activity.status ? (
        <Button
          size="sm"
          variant={closed ? "outline" : "primary"}
          loading={pending && !open}
          onClick={() =>
            void run(() => setActivityStatus(activity.id, closed ? "open" : "completed"), {
              successMessage: t(closed ? "reopened" : "done"),
            })
          }
        >
          {closed ? <RotateCcw /> : <CheckCircle2 />}
          {t(closed ? "reopen" : "complete")}
        </Button>
      ) : null}
      {dated && !closed ? (
        <Button size="sm" variant="outline" onClick={() => start("due")}>
          <CalendarClock />
          {t("reschedule")}
        </Button>
      ) : null}
      {fields.length ? (
        <Button size="sm" variant="outline" onClick={() => start("edit")}>
          <Pencil />
          {tc("edit")}
        </Button>
      ) : null}
      <Modal
        open={open !== null}
        onOpenChange={(value) => !value && setOpen(null)}
        size={open === "due" ? "sm" : "md"}
        title={t(open === "due" ? "rescheduleTitle" : "editTitle")}
        footer={
          <>
            <Button variant="outline" onClick={() => setOpen(null)}>
              {tc("cancel")}
            </Button>
            <Button type="submit" form="activity-edit" loading={pending}>
              {tc("save")}
            </Button>
          </>
        }
      >
        <form
          id="activity-edit"
          className="grid gap-4 sm:grid-cols-2"
          onSubmit={(event) => {
            event.preventDefault();
            const data = new FormData(event.currentTarget);
            const values: Record<string, unknown> = {};
            for (const field of shown) if (field !== "due_at") values[field] = String(data.get(field) ?? "");
            if (shown.some((field) => field === "due_at")) {
              values.due_at = due ? calendarWallTime(due, timezone) : null;
              if (due && !values.due_at) return setErrors({ due_at: calendar("invalidLocalTime") });
              if (!due && open === "due") return setErrors({ due_at: t("chooseDate") });
            }
            setErrors({});
            void run(
              async () => {
                const result = await editActivity(activity.id, values, activity.updated_at);
                if (!result.ok) setErrors(result.fieldErrors ?? {});
                return result;
              },
              { onSuccess: () => setOpen(null), successMessage: open === "due" ? t("moved") : undefined },
            );
          }}
        >
          {shown.some((field) => field === "subject") ? (
            <FormField label={ta("subject")} required error={errors.subject} className="sm:col-span-2">
              <Input name="subject" maxLength={300} defaultValue={activity.subject ?? ""} />
            </FormField>
          ) : null}
          {shown.some((field) => field === "priority") ? (
            <FormField label={tc("priority")}>
              <Select
                name="priority"
                defaultValue={activity.priority}
                options={LEAD_PRIORITIES.map((value) => ({ value, label: tp(value) }))}
              />
            </FormField>
          ) : null}
          {shown.some((field) => field === "due_at") ? (
            <div className={open === "due" ? "space-y-3 sm:col-span-2" : undefined}>
              <FormField label={ta("dueAt")} hint={calendar("timezoneNote", { timezone })} error={errors.due_at}>
                <DateTimeInput value={due} onChange={(event) => setDue(event.target.value)} />
              </FormField>
              {open === "due" ? (
                <div className="flex flex-wrap gap-2">
                  {([1, 3, 7] as const).map((days) => (
                    <Button key={days} type="button" size="xs" variant="outline" onClick={() => jump(days)}>
                      {t("inDays", { count: days })}
                    </Button>
                  ))}
                </div>
              ) : null}
            </div>
          ) : null}
          {shown.some((field) => field === "description") ? (
            <FormField label={tc("description")} className="sm:col-span-2">
              <Textarea name="description" rows={4} maxLength={5000} defaultValue={activity.description ?? ""} />
            </FormField>
          ) : null}
        </form>
      </Modal>
    </>
  );
}

/** One press on My Day marks the activity as done. */
export function CompleteTick({ id, subject }: { id: string; subject: string }) {
  const t = useTranslations("activityActions");
  const { run, pending } = useAction();
  return (
    <button
      type="button"
      disabled={pending}
      aria-label={t("completeNamed", { subject })}
      title={t("complete")}
      className="group/tick -my-1 -ms-2 grid size-10 shrink-0 cursor-pointer place-items-center rounded-lg text-muted hover:text-success disabled:opacity-40"
      onClick={() => void run(() => setActivityStatus(id, "completed"), { successMessage: t("done") })}
    >
      <Circle className="size-5 group-hover/tick:hidden" aria-hidden />
      <CheckCircle2 className="hidden size-5 group-hover/tick:block" aria-hidden />
    </button>
  );
}
