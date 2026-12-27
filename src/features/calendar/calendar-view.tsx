"use client";

import { ChevronLeft, ChevronRight, Plus } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Select, type Option } from "@/components/ui/select";
import { ACTIVITY_TYPES } from "@/config/site";
import { ActivityForm } from "@/features/activities/components";
import { Link } from "@/i18n/navigation";
import { cn } from "@/lib/utils";
import {
  calendarAddDays as addDays,
  calendarDay as dayKey,
  calendarVisibleDays,
  eventCalendarDays,
} from "./calendar-time";

export type CalendarEvent = {
  id: string;
  title: string;
  start: string;
  end: string | null;
  type: string;
  status: string;
  /** Null for a meeting this person was added to but may not open. */
  href: string | null;
  invited?: boolean;
  owner: string | null;
  allDay: boolean;
};
export type CalendarViewMode = "month" | "week" | "day" | "agenda";

function EventLink({
  href,
  ...props
}: {
  href: string | null;
  className: string;
  title?: string;
  children: React.ReactNode;
}) {
  return href ? <Link href={href} {...props} /> : <span {...props} />;
}

const TYPE_COLOR: Record<string, string> = {
  meeting: "bg-primary-soft text-primary-soft-foreground border-primary/30",
  call: "bg-info-soft text-info border-info/30",
  task: "bg-surface-muted text-foreground border-border",
  follow_up: "bg-warning-soft text-warning border-warning/30",
  reminder: "bg-danger-soft text-danger border-danger/30",
  email: "bg-surface-muted text-muted border-border",
  whatsapp: "bg-success-soft text-success border-success/30",
};

export function CalendarView({
  events,
  view,
  anchor,
  timezone,
  owners,
  assignable,
  who,
  filters,
  canCreate,
}: {
  events: CalendarEvent[];
  view: CalendarViewMode;
  anchor: string;
  timezone: string;
  owners: Option[];
  assignable: Option[];
  who: "mine" | "team";
  filters: { type: string | null; owner: string | null } | null;
  canCreate: boolean;
}) {
  const t = useTranslations("calendar");
  const tf = useTranslations("workspaceCalendarFilters");
  const controls = useTranslations("common");
  const tt = useTranslations("activities.types");
  const locale = useLocale();
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [creating, setCreating] = useState(false);
  const intlLocale = locale === "ar" ? "ar-AE" : "en-AE";

  const byDay = useMemo(() => {
    const map = new Map<string, CalendarEvent[]>();
    const days = calendarVisibleDays(anchor, view);
    for (const e of events) {
      for (const day of eventCalendarDays(e.start, e.end, days, timezone)) {
        const list = map.get(day) ?? [];
        list.push(e);
        map.set(day, list);
      }
    }
    for (const list of map.values())
      list.sort((a, b) => Number(b.allDay) - Number(a.allDay) || Date.parse(a.start) - Date.parse(b.start));
    return map;
  }, [events, timezone, anchor, view]);

  const go = (patch: Record<string, string>) => {
    const next = new URLSearchParams(params.toString());
    for (const [k, v] of Object.entries(patch)) next.set(k, v);
    router.push(`${pathname}?${next.toString()}`);
  };
  const shift = (dir: 1 | -1) => {
    if (view === "month") {
      const d = new Date(`${anchor}T12:00:00Z`);
      d.setUTCMonth(d.getUTCMonth() + dir, 1);
      go({ date: d.toISOString().slice(0, 10) });
    } else go({ date: addDays(anchor, dir * (view === "week" ? 7 : view === "agenda" ? 14 : 1)) });
  };
  const today = dayKey(new Date(), timezone);
  const time = (iso: string) =>
    new Intl.DateTimeFormat(intlLocale, { timeZone: timezone, hour: "2-digit", minute: "2-digit" }).format(
      new Date(iso),
    );
  const title = new Intl.DateTimeFormat(intlLocale, {
    month: "long",
    year: "numeric",
    ...(view === "day" ? { day: "numeric", weekday: "long" } : {}),
    timeZone: "UTC",
  }).format(new Date(`${anchor}T12:00:00Z`));
  const weekdayNames = Array.from({ length: 7 }, (_, i) =>
    new Intl.DateTimeFormat(intlLocale, { weekday: "short", timeZone: "UTC" }).format(
      new Date(Date.UTC(2024, 0, 1 + i)),
    ),
  );

  const EventChip = ({ e }: { e: CalendarEvent }) => (
    <EventLink
      href={e.href}
      className={cn(
        "block truncate rounded border px-1.5 py-0.5 text-2xs hover:brightness-95",
        TYPE_COLOR[e.type] ?? TYPE_COLOR.task,
        e.status === "completed" && "line-through opacity-60",
      )}
      title={`${e.title} · ${e.invited ? t("invited") : tt(e.type as "task")}${e.invited && e.owner ? ` · ${e.owner}` : ""}`}
    >
      {!e.allDay ? <span className="tabular opacity-75">{time(e.start)} </span> : null}
      {e.title}
    </EventLink>
  );

  let body: React.ReactNode;
  if (view === "month") {
    const days = calendarVisibleDays(anchor, view);
    body = (
      <div role="grid" aria-label={title}>
        <div
          className="grid grid-cols-7 border-b border-border bg-surface-muted/60 text-center text-xs font-medium text-muted"
          role="row"
        >
          {weekdayNames.map((w) => (
            <div key={w} className="py-2" role="columnheader">
              {w}
            </div>
          ))}
        </div>
        <div className="grid grid-cols-7">
          {days.map((d) => {
            const list = byDay.get(d) ?? [];
            const inMonth = d.slice(0, 7) === anchor.slice(0, 7);
            return (
              <div
                key={d}
                role="gridcell"
                className={cn(
                  "min-h-24 border-e border-b border-border p-1 sm:min-h-28",
                  !inMonth && "bg-surface-muted/40",
                )}
              >
                <button
                  type="button"
                  onClick={() => go({ view: "day", date: d })}
                  className={cn(
                    "mb-1 flex size-6 items-center justify-center rounded-full text-xs",
                    d === today
                      ? "bg-primary font-semibold text-primary-foreground"
                      : inMonth
                        ? "text-foreground hover:bg-surface-muted"
                        : "text-subtle",
                  )}
                  aria-label={d}
                >
                  {Number(d.slice(8))}
                </button>
                <div className="space-y-0.5">
                  {list.slice(0, 3).map((e) => (
                    <EventChip key={e.id} e={e} />
                  ))}
                  {list.length > 3 ? (
                    <button
                      type="button"
                      className="text-2xs text-muted hover:text-foreground"
                      onClick={() => go({ view: "day", date: d })}
                    >
                      +{list.length - 3}
                    </button>
                  ) : null}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );
  } else if (view === "week" || view === "day") {
    const days = calendarVisibleDays(anchor, view);
    body = (
      <div
        className={cn(
          "grid divide-x divide-border rtl:divide-x-reverse",
          view === "week" ? "grid-cols-1 md:grid-cols-7" : "grid-cols-1",
        )}
      >
        {days.map((d) => (
          <section key={d} className="min-h-64 p-2" aria-label={d}>
            <h3 className={cn("mb-2 text-xs font-semibold", d === today ? "text-primary" : "text-muted")}>
              {new Intl.DateTimeFormat(intlLocale, {
                weekday: "short",
                day: "numeric",
                month: "short",
                timeZone: "UTC",
              }).format(new Date(`${d}T12:00:00Z`))}
            </h3>
            <div className="space-y-1">
              {(byDay.get(d) ?? []).map((e) => (
                <EventLink
                  key={e.id}
                  href={e.href}
                  className={cn("block rounded-md border px-2 py-1.5 text-xs", TYPE_COLOR[e.type] ?? TYPE_COLOR.task)}
                >
                  <span className="block font-medium">{e.title}</span>
                  <span className="tabular opacity-80">
                    {e.allDay ? t("day") : `${time(e.start)}${e.end ? ` – ${time(e.end)}` : ""}`} ·{" "}
                    {e.invited ? t("invited") : tt(e.type as "task")}
                    {e.owner ? ` · ${e.owner}` : ""}
                  </span>
                </EventLink>
              ))}
              {(byDay.get(d) ?? []).length === 0 && view === "day" ? (
                <p className="py-10 text-center text-sm text-muted">{t("noEvents")}</p>
              ) : null}
            </div>
          </section>
        ))}
      </div>
    );
  } else {
    const keys = [...byDay.keys()].filter((k) => k >= anchor).sort();
    body =
      keys.length === 0 ? (
        <p className="py-14 text-center text-sm text-muted">{t("noEvents")}</p>
      ) : (
        <ol className="divide-y divide-border">
          {keys.map((k) => (
            <li key={k} className="grid gap-2 px-4 py-3 sm:grid-cols-[160px_1fr]">
              <p className={cn("text-sm font-medium", k === today && "text-primary")}>
                {new Intl.DateTimeFormat(intlLocale, {
                  weekday: "long",
                  day: "numeric",
                  month: "short",
                  timeZone: "UTC",
                }).format(new Date(`${k}T12:00:00Z`))}
              </p>
              <ul className="space-y-1">
                {(byDay.get(k) ?? []).map((e) => (
                  <li key={e.id}>
                    <EventLink href={e.href} className="flex items-center gap-2 text-sm hover:text-primary">
                      <span className="tabular w-14 shrink-0 text-xs text-muted">{e.allDay ? "—" : time(e.start)}</span>
                      <span className={cn("size-2 shrink-0 rounded-full border", TYPE_COLOR[e.type])} aria-hidden />
                      <span className="truncate">{e.title}</span>
                      <span className="text-xs text-muted">
                        {e.invited ? t("invited") : tt(e.type as "task")}
                        {e.invited && e.owner ? ` · ${e.owner}` : ""}
                      </span>
                    </EventLink>
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ol>
      );
  }

  return (
    <div className="min-w-0">
      <div className="flex flex-wrap items-center gap-2 border-b border-border px-4 py-3">
        <div className="flex items-center gap-1">
          <Button
            variant="outline"
            size="icon-sm"
            className="size-11 sm:size-9"
            onClick={() => shift(-1)}
            aria-label={controls("previous")}
          >
            <ChevronLeft className="rtl:rotate-180" />
          </Button>
          <Button variant="outline" size="sm" className="min-h-11 sm:min-h-9" onClick={() => go({ date: today })}>
            {t("today")}
          </Button>
          <Button
            variant="outline"
            size="icon-sm"
            className="size-11 sm:size-9"
            onClick={() => shift(1)}
            aria-label={controls("next")}
          >
            <ChevronRight className="rtl:rotate-180" />
          </Button>
        </div>
        <h2 className="text-sm font-semibold" aria-live="polite">
          {title}
        </h2>
        <div className="ms-auto flex flex-wrap items-center gap-2">
          <div className="inline-flex flex-wrap rounded-lg border border-border bg-surface-muted/30 p-0.5" role="group">
            {(["month", "week", "day", "agenda"] as const).map((v) => (
              <button
                key={v}
                type="button"
                aria-pressed={view === v}
                onClick={() => go({ view: v })}
                className={cn(
                  "min-h-11 rounded-md px-2.5 py-1 text-xs font-medium sm:min-h-8",
                  view === v ? "bg-primary-soft text-primary-soft-foreground" : "text-muted hover:text-foreground",
                )}
              >
                {t(v)}
              </button>
            ))}
          </div>
          <div className="inline-flex flex-wrap rounded-lg border border-border bg-surface-muted/30 p-0.5" role="group">
            {(["mine", "team"] as const).map((w) => (
              <button
                key={w}
                type="button"
                aria-pressed={(params.get("who") ?? "mine") === w}
                onClick={() => go({ who: w, owner: "all" })}
                className={cn(
                  "min-h-11 rounded-md px-2.5 py-1 text-xs font-medium sm:min-h-8",
                  (params.get("who") ?? "mine") === w
                    ? "bg-primary-soft text-primary-soft-foreground"
                    : "text-muted hover:text-foreground",
                )}
              >
                {w === "mine" ? t("myCalendar") : t("teamCalendar")}
              </button>
            ))}
          </div>
          <Select
            className="min-w-36"
            aria-label={tf("type")}
            value={filters?.type ?? "all"}
            onChange={(event) => go({ type: event.target.value })}
            options={[
              { value: "all", label: tf("allTypes") },
              ...ACTIVITY_TYPES.map((value) => ({ value, label: tt(value) })),
            ]}
          />
          {who === "team" ? (
            <Select
              className="min-w-40"
              aria-label={tf("owner")}
              value={filters?.owner ?? "all"}
              onChange={(event) => go({ owner: event.target.value })}
              options={[{ value: "all", label: tf("allOwners") }, ...owners]}
            />
          ) : null}
          {canCreate ? (
            <Button size="sm" className="min-h-11 sm:min-h-9" onClick={() => setCreating(true)}>
              <Plus />
              {t("newEvent")}
            </Button>
          ) : null}
        </div>
      </div>
      {!filters ? (
        <div
          className="flex flex-wrap items-center gap-2 border-b border-border px-4 py-3 text-sm text-warning"
          role="status"
        >
          {tf("invalid")}
          <Button variant="outline" size="sm" onClick={() => go({ type: "all", owner: "all" })}>
            {tf("reset")}
          </Button>
        </div>
      ) : null}
      {view === "week" || view === "month" ? (
        <section className="overflow-x-auto" tabIndex={0} aria-label={title}>
          <div className="min-w-[34rem]">{body}</div>
        </section>
      ) : (
        body
      )}
      <p className="border-t border-border px-4 py-2 text-2xs text-muted">{t("timezoneNote", { timezone })}</p>
      <ActivityForm
        calendarTimezone={timezone}
        open={creating}
        onOpenChange={setCreating}
        owners={assignable}
        defaults={{ type: "meeting" }}
      />
    </div>
  );
}
