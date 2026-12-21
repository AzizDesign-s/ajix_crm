"use client";

import { CheckCircle2, Circle, Plus, Trash2 } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/controls";
import { OptimusTable } from "@/components/platform/optimus-table";
import { EmptyState } from "@/components/ui/feedback";
import { FormField } from "@/components/ui/form-field";
import { DateInput, DateTimeInput, Input, Textarea } from "@/components/ui/input";
import { Modal } from "@/components/ui/overlay";
import { Select, type Option } from "@/components/ui/select";
import { ACTIVITY_TYPES, LEAD_PRIORITIES } from "@/config/site";
import { deleteActivity, saveActivity, setActivityStatus } from "@/features/records/actions";
import { useAction } from "@/hooks/use-action";
import { Link } from "@/i18n/navigation";
import { cn, formatDateTime } from "@/lib/utils";

export type ActivityRow = {
  id: string;
  type: string;
  subject: string;
  status: string;
  priority: string;
  due_at: string | null;
  start_at: string | null;
  owner_name: string | null;
  related: { href: string; label: string } | null;
  can_edit: boolean;
};

export function ActivityForm({
  open,
  onOpenChange,
  owners,
  defaults,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  owners: Option[];
  defaults?: Record<string, string>;
}) {
  const t = useTranslations("activities");
  const tc = useTranslations("common");
  const tt = useTranslations("activities.types");
  const tp = useTranslations("priority");
  const { run, pending } = useAction();
  const [type, setType] = useState(defaults?.type ?? "task");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const scheduled = type === "meeting";
  const iso = (v: FormDataEntryValue | null) => (v ? new Date(String(v)).toISOString() : null);
  return (
    <Modal
      open={open}
      onOpenChange={onOpenChange}
      title={t("new")}
      footer={
        <>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            {tc("cancel")}
          </Button>
          <Button type="submit" form="activity-form" loading={pending}>
            {tc("save")}
          </Button>
        </>
      }
    >
      <form
        id="activity-form"
        className="grid gap-4 sm:grid-cols-2"
        onSubmit={async (e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          const ok = await run(async () => {
            const r = await saveActivity({
              type,
              subject: f.get("subject"),
              description: f.get("description"),
              priority: f.get("priority"),
              due_at: scheduled ? null : iso(f.get("due_at")),
              start_at: scheduled ? iso(f.get("start_at")) : null,
              end_at: scheduled ? iso(f.get("end_at")) : null,
              location: f.get("location"),
              owner_id: f.get("owner_id"),
              recurrence: f.get("recurrence"),
              recurrence_until: f.get("recurrence_until"),
              all_day: f.get("all_day") === "on",
              ...(defaults ?? {}),
            });
            if (!r.ok) setErrors(r.fieldErrors ?? {});
            return r;
          });
          if (ok) onOpenChange(false);
        }}
      >
        <FormField label={tc("type")}>
          <Select
            value={type}
            onChange={(e) => setType(e.target.value)}
            options={ACTIVITY_TYPES.map((v) => ({ value: v, label: tt(v) }))}
          />
        </FormField>
        <FormField label={tc("priority")}>
          <Select
            name="priority"
            defaultValue="medium"
            options={LEAD_PRIORITIES.map((p) => ({ value: p, label: tp(p) }))}
          />
        </FormField>
        <FormField label={t("subject")} required error={errors.subject} className="sm:col-span-2">
          <Input name="subject" maxLength={300} />
        </FormField>
        {scheduled ? (
          <>
            <FormField label={t("startAt")} required>
              <DateTimeInput name="start_at" />
            </FormField>
            <FormField label={t("endAt")} error={errors.end_at}>
              <DateTimeInput name="end_at" />
            </FormField>
            <FormField label={t("location")} className="sm:col-span-2">
              <Input name="location" />
            </FormField>
          </>
        ) : (
          <FormField label={t("dueAt")}>
            <DateTimeInput name="due_at" />
          </FormField>
        )}
        <FormField label={tc("owner")}>
          <Select name="owner_id" options={owners} />
        </FormField>
        <FormField label={t("recurrence")}>
          <Select
            name="recurrence"
            options={[
              { value: "", label: t("recurrenceNone") },
              { value: "daily", label: t("recurrences.daily") },
              { value: "weekly", label: t("recurrences.weekly") },
              { value: "monthly", label: t("recurrences.monthly") },
            ]}
          />
        </FormField>
        <FormField label={`${t("recurrence")} · ${tc("to")}`}>
          <DateInput name="recurrence_until" />
        </FormField>
        <div className="sm:col-span-2">
          <Checkbox name="all_day" label={t("allDay")} />
        </div>
        <FormField label={tc("description")} className="sm:col-span-2">
          <Textarea name="description" rows={3} />
        </FormField>
      </form>
    </Modal>
  );
}

export function ActivityList({
  rows,
  owners,
  timezone,
  canCreate,
}: {
  rows: ActivityRow[];
  owners: Option[];
  timezone: string;
  canCreate: boolean;
}) {
  const t = useTranslations("activities");
  const tt = useTranslations("activities.types");
  const tp = useTranslations("priority");
  const tc = useTranslations("common");
  const locale = useLocale();
  const params = useSearchParams();
  const router = useRouter();
  const { run, pending } = useAction();
  const [open, setOpen] = useState(params.get("new") === "1");
  const [now] = useState(() => Date.now());

  return (
    <>
      {canCreate ? (
        <div className="flex justify-end border-b border-border px-4 py-3">
          <Button size="sm" onClick={() => setOpen(true)}>
            <Plus />
            {t("new")}
          </Button>
        </div>
      ) : null}
      <OptimusTable
        id="workspace-activities"
        labels={{
          empty: t("emptyTitle"),
          columns: locale === "ar" ? "الأعمدة" : "Columns",
          reset: locale === "ar" ? "إعادة ضبط الأعمدة" : "Reset columns",
        }}
        emptyState={<EmptyState title={t("emptyTitle")} body={t("emptyBody")} />}
        columns={[
          { key: "subject", label: locale === "ar" ? "الموضوع" : "Subject", required: true },
          { key: "type", label: tc("type") },
          { key: "due", label: tc("date") },
          { key: "priority", label: tc("priority") },
          { key: "owner", label: tc("owner") },
          { key: "actions", label: locale === "ar" ? "الإجراءات" : "Actions", required: true },
        ]}
        rows={rows.map((a) => {
          const at = a.due_at ?? a.start_at;
          const done = a.status === "completed" || a.status === "cancelled";
          const overdue = !done && at && Date.parse(at) < now;
          return {
            key: a.id,
            cells: {
              subject: (
                <div className="max-w-sm whitespace-normal">
                  <p className={cn("text-sm font-medium break-words", done && "text-muted line-through")}>
                    {a.subject}
                  </p>
                  {a.related ? (
                    <Link href={a.related.href} className="text-xs text-primary hover:underline">
                      {a.related.label}
                    </Link>
                  ) : null}
                </div>
              ),
              type: tt(a.type as "task"),
              due: at ? (
                <time dateTime={at} className={cn(overdue && "font-medium text-danger")}>
                  {formatDateTime(at, locale, timezone)}
                  {overdue ? " · " + t("overdue") : ""}
                </time>
              ) : (
                "–"
              ),
              priority: tp(a.priority as "low"),
              owner: a.owner_name ?? "–",
              actions: (
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    disabled={!a.can_edit || pending}
                    onClick={() =>
                      void run(() => setActivityStatus(a.id, a.status === "completed" ? "open" : "completed"))
                    }
                    className="grid size-10 place-items-center rounded-md text-muted hover:text-success disabled:opacity-40"
                    aria-label={a.status === "completed" ? t("reopen") : t("complete")}
                    aria-pressed={a.status === "completed"}
                  >
                    {a.status === "completed" ? (
                      <CheckCircle2 className="size-5 text-success" aria-hidden />
                    ) : (
                      <Circle className="size-5" aria-hidden />
                    )}
                  </button>
                  {a.can_edit ? (
                    <Button
                      size="icon-sm"
                      variant="ghost"
                      className="size-10"
                      aria-label={tc("delete")}
                      onClick={() => window.confirm(tc("areYouSure")) && void run(() => deleteActivity(a.id))}
                    >
                      <Trash2 aria-hidden />
                    </Button>
                  ) : null}
                </div>
              ),
            },
          };
        })}
      />
      <ActivityForm
        open={open}
        onOpenChange={(o) => {
          setOpen(o);
          if (!o && params.get("new")) router.replace(window.location.pathname);
        }}
        owners={owners}
      />
    </>
  );
}
