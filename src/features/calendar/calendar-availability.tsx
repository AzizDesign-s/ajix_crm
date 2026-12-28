"use client";

import { CalendarSearch } from "lucide-react";
import { useActionState, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { Modal } from "@/components/ui/overlay";
import { Select } from "@/components/ui/select";
import { checkCalendarAvailability } from "./calendar-availability-action";
import { calendarAddDays } from "./calendar-time";

export function CalendarAvailability({
  org,
  people,
  today,
  timezone,
}: {
  org: string;
  people: { value: string; label: string }[];
  today: string;
  timezone: string;
}) {
  const t = useTranslations("calendarAvailability");
  const locale = useLocale();
  const [open, setOpen] = useState(false);
  const [state, submit, pending] = useActionState(checkCalendarAvailability.bind(null, org), null);
  const clock = new Intl.DateTimeFormat(locale, { timeStyle: "short", timeZone: timezone });
  return (
    <>
      <Button variant="outline" onClick={() => setOpen(true)}>
        <CalendarSearch aria-hidden />
        {t("title")}
      </Button>
      <Modal open={open} onOpenChange={setOpen} title={t("title")} description={t("note", { timezone })}>
        <div className="space-y-4">
          <form action={submit} className="grid items-end gap-3 sm:grid-cols-[1fr_1fr_auto]">
            <FormField label={t("person")}>
              <Select required name="owner" options={people} />
            </FormField>
            <FormField label={t("date")}>
              <Input
                required
                type="date"
                name="day"
                min={today}
                max={calendarAddDays(today, 14)}
                defaultValue={today}
              />
            </FormField>
            <Button type="submit" loading={pending}>
              {t("check")}
            </Button>
          </form>
          {state?.status === "available" ? (
            <div>
              <p role="status" className="mb-2 text-sm">
                {t("result", {
                  person: people.find((person) => person.value === state.owner)?.label ?? t("person"),
                  date: state.date,
                })}
              </p>
              <ul className="grid grid-cols-[repeat(auto-fit,minmax(9rem,1fr))] gap-2" aria-label={t("title")}>
                {state.slots.map((slot) => (
                  <li
                    key={slot.from}
                    className={
                      slot.busy
                        ? "rounded-lg border border-warning/30 bg-warning-soft p-2 text-sm"
                        : "rounded-lg border border-border p-2 text-sm"
                    }
                  >
                    <div dir="auto">
                      <time dateTime={slot.from}>{clock.format(new Date(slot.from))}</time> –{" "}
                      <time dateTime={slot.to}>{clock.format(new Date(slot.to))}</time>
                    </div>
                    <span className={slot.busy ? "font-semibold text-foreground" : "text-muted"}>
                      {t(slot.busy ? "busy" : "noBlock")}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            state && (
              <p role="status" className="text-sm">
                {t(state.status)}
              </p>
            )
          )}
        </div>
      </Modal>
    </>
  );
}
