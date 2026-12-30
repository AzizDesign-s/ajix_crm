"use client";

import { toast } from "sonner";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { RecordPicker, type PickedRecord } from "@/components/shared/record-picker";
import { meetingParticipants } from "@/features/calendar/meeting-participants-action";
import { useFormatLocale } from "@/components/format-locale";
import { RepeatTaskButton } from "./repeat-task-button";

import { CheckCircle2, Circle, ClipboardList, Plus, Trash2, X } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useRouter, useSearchParams } from "next/navigation";
import { useState, type ReactNode } from "react";
import { Badge } from "@/components/ui/badge";
import { Button, buttonClass } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/controls";
import { OptimusTable } from "@/components/platform/optimus-table";
import { EmptyState } from "@/components/ui/feedback";
import { FormField } from "@/components/ui/form-field";
import { DateInput, DateTimeInput, Input, Textarea } from "@/components/ui/input";
import { Modal } from "@/components/ui/overlay";
import { Select, type Option } from "@/components/ui/select";
import { ACTIVITY_TYPES, LEAD_PRIORITIES } from "@/config/site";
import { ActivityTypeIcon } from "./activity-type";
import { ActivityBulkBar } from "./bulk-bar";
import { requestedActivityType } from "./quick-types";
import { deleteActivity, saveActivity, setActivityStatus } from "@/features/records/actions";
import { calendarWallTime } from "@/features/calendar/calendar-time";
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
  can_repeat?: boolean;
  can_edit: boolean;
  can_delete: boolean;
};

export function ActivityForm({
  open,
  onOpenChange,
  owners,
  defaults,
  calendarTimezone,
  recurrenceTimezone,
  people,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  owners: Option[];
  defaults?: Record<string, string>;
  calendarTimezone?: string;
  recurrenceTimezone?: string;
  /** Colleagues who can be asked to join a meeting. */
  people?: Option[];
}) {
  const t = useTranslations("activities");
  const tc = useTranslations("common");
  const tt = useTranslations("activities.types");
  const calendar = useTranslations("calendar");
  const tp = useTranslations("priority");
  const { run, pending } = useAction();
  const [type, setType] = useState(defaults?.type ?? "task");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const scheduled = type === "meeting";
  const [customer, setCustomer] = useState<PickedRecord | null>(null);
  const [guests, setGuests] = useState<Option[]>([]);
  const [repeats, setRepeats] = useState(false);
  // A call that already happened needs its result, not a due date or a repeat.
  const logged = defaults?.status === "completed";
  const call = type === "call";
  const linked = ["lead_id", "contact_id", "company_id", "deal_id", "quotation_id"].some((key) => defaults?.[key]);
  const inviting = scheduled && !repeats && Boolean(people?.length);
  const iso = (v: FormDataEntryValue | null, zone?: string) =>
    !v ? null : zone ? calendarWallTime(String(v), zone) : new Date(String(v)).toISOString();
  return (
    <Modal
      open={open}
      onOpenChange={onOpenChange}
      title={logged ? t("logCall") : t("new")}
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
          const zone = calendarTimezone ?? (f.get("recurrence") ? recurrenceTimezone : undefined);
          const values = {
            due_at: scheduled ? null : iso(f.get("due_at"), zone),
            start_at: scheduled ? iso(f.get("start_at"), zone) : null,
            end_at: scheduled ? iso(f.get("end_at"), zone) : null,
          };
          const activeFields = scheduled ? (["start_at", "end_at"] as const) : (["due_at"] as const);
          const invalid = activeFields.filter((field) => f.get(field) && !values[field]);
          if (invalid.length) {
            setErrors(Object.fromEntries(invalid.map((field) => [field, calendar("invalidLocalTime")])));
            return;
          }
          setErrors({});
          const ok = await run(async () => {
            const r = await saveActivity({
              subject: f.get("subject"),
              description: f.get("description"),
              // Not asked for a call that already happened.
              priority: f.get("priority") ?? undefined,
              ...values,
              location: f.get("location"),
              owner_id: f.get("owner_id"),
              recurrence: f.get("recurrence"),
              recurrence_until: f.get("recurrence_until"),
              all_day: f.get("all_day") === "on",
              ...(call
                ? {
                    direction: f.get("direction"),
                    duration_minutes: f.get("duration_minutes"),
                    outcome: f.get("outcome"),
                  }
                : {}),
              ...(customer ? { [`${customer.kind}_id`]: customer.id } : {}),
              ...(defaults ?? {}),
              type,
            });
            if (!r.ok) {
              setErrors(r.fieldErrors ?? {});
              return r;
            }
            let missed = 0;
            for (const guest of inviting ? guests : [])
              if ((await meetingParticipants(r.data.id, "add", guest.value)).status !== "saved") missed += 1;
            // The meeting itself is saved, so this is a note beside the success message.
            if (missed) toast.warning(t("guestsMissed", { count: missed }));
            return r;
          });
          if (ok) onOpenChange(false);
        }}
      >
        {calendarTimezone ? (
          <p className="text-sm text-muted sm:col-span-2">{calendar("timezoneNote", { timezone: calendarTimezone })}</p>
        ) : null}
        {logged ? null : (
          <FormField label={tc("type")}>
            <Select
              value={type}
              onChange={(e) => setType(e.target.value)}
              options={ACTIVITY_TYPES.map((v) => ({ value: v, label: tt(v) }))}
            />
          </FormField>
        )}
        {logged ? null : (
          <FormField label={tc("priority")}>
            <Select
              name="priority"
              defaultValue="medium"
              options={LEAD_PRIORITIES.map((p) => ({ value: p, label: tp(p) }))}
            />
          </FormField>
        )}
        <FormField label={t("subject")} required error={errors.subject} className="sm:col-span-2">
          <Input name="subject" maxLength={300} />
        </FormField>
        {linked ? null : (
          <FormField label={t("customer")} hint={t("customerHint")} className="sm:col-span-2">
            <RecordPicker
              label={t("customer")}
              kinds={["lead", "contact", "company", "deal"]}
              value={customer}
              onChange={setCustomer}
            />
          </FormField>
        )}
        {call ? (
          <>
            <FormField label={t("direction")}>
              <Select
                name="direction"
                defaultValue="outbound"
                options={[
                  { value: "outbound", label: t("outbound") },
                  { value: "inbound", label: t("inbound") },
                ]}
              />
            </FormField>
            <FormField label={t("duration")} error={errors.duration_minutes}>
              <Input name="duration_minutes" type="number" min={0} max={1440} />
            </FormField>
            <FormField label={t("outcome")} error={errors.outcome} className="sm:col-span-2">
              <Input name="outcome" maxLength={1000} />
            </FormField>
          </>
        ) : null}
        {logged ? null : scheduled ? (
          <>
            <FormField label={t("startAt")} required error={errors.start_at}>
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
          <FormField label={t("dueAt")} error={errors.due_at}>
            <DateTimeInput name="due_at" />
          </FormField>
        )}
        {scheduled && people?.length === 0 ? (
          <p className="text-xs text-muted sm:col-span-2">{t("guestsNone")}</p>
        ) : null}
        {inviting ? (
          <div className="sm:col-span-2">
            <FormField label={t("guests")} hint={t("guestsHint")}>
              <SearchableSelect
                label={t("guests")}
                value=""
                clearable={false}
                placeholder={t("guestsAdd")}
                options={(people ?? []).filter((person) => !guests.some((guest) => guest.value === person.value))}
                onChange={(value) => {
                  const person = people?.find((option) => option.value === value);
                  if (person) setGuests((list) => [...list, person]);
                }}
              />
            </FormField>
            {guests.length ? (
              <ul className="mt-2 flex flex-wrap gap-2">
                {guests.map((guest) => (
                  <li key={guest.value}>
                    <Button
                      size="sm"
                      variant="outline"
                      aria-label={t("guestRemove", { name: guest.label })}
                      onClick={() => setGuests((list) => list.filter((other) => other.value !== guest.value))}
                    >
                      <bdi>{guest.label}</bdi>
                      <X />
                    </Button>
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
        ) : null}
        <FormField label={tc("owner")}>
          <Select name="owner_id" options={owners} />
        </FormField>
        {logged ? null : (
          <>
            <FormField
              label={t("recurrence")}
              hint={t("seriesHint", { timezone: calendarTimezone ?? recurrenceTimezone ?? "" })}
            >
              <Select
                name="recurrence"
                onChange={(event) => setRepeats(Boolean(event.target.value))}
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
          </>
        )}
        <FormField label={tc("description")} className="sm:col-span-2">
          <Textarea name="description" rows={3} />
        </FormField>
      </form>
    </Modal>
  );
}

/** The page's main action. A quick-create link opens the same form through the address. */
export function NewActivity({ owners, people, timezone }: { owners: Option[]; people?: Option[]; timezone: string }) {
  const t = useTranslations("activities");
  const params = useSearchParams();
  const router = useRouter();
  const requested = requestedActivityType(params.get("type"));
  const [open, setOpen] = useState(params.get("new") === "1");
  return (
    <>
      <Button onClick={() => setOpen(true)}>
        <Plus />
        {t("new")}
      </Button>
      <ActivityForm
        open={open}
        onOpenChange={(o) => {
          setOpen(o);
          if (!o && params.get("new")) router.replace(window.location.pathname);
        }}
        owners={owners}
        people={people}
        recurrenceTimezone={timezone}
        defaults={params.get("new") && requested ? { type: requested } : undefined}
      />
    </>
  );
}

export function ActivityList({
  rows,
  timezone,
  toolbar,
  footer,
  repeatOrganizationId,
  assignable = [],
}: {
  rows: ActivityRow[];
  timezone: string;
  toolbar?: ReactNode;
  footer?: ReactNode;
  repeatOrganizationId?: string;
  /** People this person may give work to. */
  assignable?: Option[];
}) {
  const checklist = useTranslations("taskChecklist");
  const t = useTranslations("activities");
  const tt = useTranslations("activities.types");

  const tp = useTranslations("priority");
  const tc = useTranslations("common");
  const confirmText = useTranslations("confirmActions");
  const locale = useLocale();
  const formatLocale = useFormatLocale();
  const { run, pending } = useAction();
  const [now] = useState(() => Date.now());
  const bulk = useTranslations("activityBulk");
  // Many activities share a subject, such as "Call to confirm budget". The date tells them apart.
  const nameOf = (a: ActivityRow) => {
    const at = a.due_at ?? a.start_at;
    return at ? `${a.subject}, ${formatDateTime(at, formatLocale, timezone)}` : a.subject;
  };
  const [picked, setPicked] = useState<string[]>([]);
  const open = rows.filter((a) => a.can_edit && a.status !== "completed" && a.status !== "cancelled").map((a) => a.id);
  const chosen = picked.filter((id) => open.includes(id));
  const all = open.length > 0 && chosen.length === open.length;

  return (
    <>
      {open.length ? (
        <div className="mb-3 overflow-hidden rounded-xl border border-border bg-surface shadow-xs">
          <div className="px-4 py-2.5">
            <Checkbox
              label={bulk("all")}
              checked={all ? true : chosen.length ? "indeterminate" : false}
              onCheckedChange={() => setPicked(all ? [] : open)}
            />
          </div>
          {chosen.length ? <ActivityBulkBar ids={chosen} owners={assignable} onDone={() => setPicked([])} /> : null}
        </div>
      ) : null}
      <OptimusTable
        adjustable
        allowCards
        toolbar={toolbar}
        footer={footer}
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
                <div className="flex max-w-sm min-w-44 items-start gap-2.5 whitespace-normal">
                  {open.includes(a.id) ? (
                    <Checkbox
                      className="mt-1.5"
                      checked={chosen.includes(a.id)}
                      onCheckedChange={(on) =>
                        setPicked((now) => (on ? [...now, a.id] : now.filter((id) => id !== a.id)))
                      }
                      aria-label={bulk("pick", { subject: nameOf(a) })}
                    />
                  ) : open.length ? (
                    <span className="w-4 shrink-0" aria-hidden />
                  ) : null}
                  <ActivityTypeIcon type={a.type} />
                  <div className="min-w-0">
                    <Link
                      href={"/app/activities/" + a.id}
                      className={cn(
                        "block py-0.5 text-sm font-medium break-words hover:underline",
                        done && "text-muted line-through",
                      )}
                    >
                      <bdi>{a.subject}</bdi>
                    </Link>
                    {a.related ? (
                      <Link
                        href={a.related.href}
                        className="block py-1 text-xs break-words text-primary hover:underline"
                      >
                        <bdi>{a.related.label}</bdi>
                      </Link>
                    ) : null}
                  </div>
                </div>
              ),
              type: <span className="whitespace-nowrap">{tt(a.type as "task")}</span>,
              due: at ? (
                <div className="space-y-1">
                  <time dateTime={at} className="block sm:whitespace-nowrap">
                    {formatDateTime(at, formatLocale, timezone)}
                  </time>
                  {overdue ? <Badge tone="red">{t("overdue")}</Badge> : null}
                </div>
              ) : (
                "—"
              ),
              priority: (
                <Badge tone={a.priority === "urgent" || a.priority === "high" ? "red" : "slate"}>
                  {tp(a.priority as "low")}
                </Badge>
              ),
              owner: a.owner_name ? <bdi>{a.owner_name}</bdi> : "—",
              actions: (
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    disabled={!a.can_edit || pending}
                    onClick={() =>
                      void run(() => setActivityStatus(a.id, a.status === "completed" ? "open" : "completed"))
                    }
                    className="grid size-10 place-items-center rounded-md text-muted hover:text-success disabled:opacity-40"
                    aria-label={`${a.status === "completed" ? t("reopen") : t("complete")}: ${nameOf(a)}`}
                    aria-pressed={a.status === "completed"}
                  >
                    {a.status === "completed" ? (
                      <CheckCircle2 className="size-5 text-success" aria-hidden />
                    ) : (
                      <Circle className="size-5" aria-hidden />
                    )}
                  </button>
                  {a.type === "task" ? (
                    <Link
                      href={"/app/activities/" + a.id + "/checklist"}
                      className={buttonClass("ghost", "icon-sm", "size-10 shrink-0")}
                      aria-label={`${checklist("title")}: ${nameOf(a)}`}
                    >
                      <ClipboardList aria-hidden />
                    </Link>
                  ) : null}
                  {a.can_repeat && repeatOrganizationId ? (
                    <RepeatTaskButton id={a.id} organizationId={repeatOrganizationId} timezone={timezone} />
                  ) : null}
                  {a.can_delete ? (
                    <Button
                      size="icon-sm"
                      variant="ghost"
                      className="size-10"
                      aria-label={`${tc("delete")}: ${nameOf(a)}`}
                      onClick={() =>
                        window.confirm(`${tc("areYouSure")} ${confirmText("record.body")}`) &&
                        void run(() => deleteActivity(a.id))
                      }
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
    </>
  );
}
