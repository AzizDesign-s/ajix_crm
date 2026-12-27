"use client";

import { useActionState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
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
  const [state, submit, pending] = useActionState(checkCalendarAvailability.bind(null, org), null);
  const clock = new Intl.DateTimeFormat(locale, { timeStyle: "short", timeZone: timezone });
  return (
    <Card>
      <CardHeader title={t("title")} description={t("note", { timezone })} />
      <CardBody className="space-y-3">
        <form action={submit} className="flex flex-wrap items-end gap-2">
          <label className="space-y-1 text-sm">
            <span className="block">{t("person")}</span>
            <select required name="owner" className="max-w-full rounded-md border border-border-strong bg-surface p-2">
              {people.map((person) => (
                <option value={person.value} key={person.value}>
                  {person.label}
                </option>
              ))}
            </select>
          </label>
          <label className="space-y-1 text-sm">
            <span className="block">{t("date")}</span>
            <Input required type="date" name="day" min={today} max={calendarAddDays(today, 14)} defaultValue={today} />
          </label>
          <Button type="submit" size="sm" loading={pending}>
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
                <li key={slot.from} className="rounded-md border border-border p-2 text-sm">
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
      </CardBody>
    </Card>
  );
}
