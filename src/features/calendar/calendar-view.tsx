"use client";

import { ChevronLeft, ChevronRight, Plus } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/feedback";
import { Segment, SegmentedGroup } from "@/components/ui/segmented";
import { Select, type Option } from "@/components/ui/select";
import { ACTIVITY_TYPES } from "@/config/site";
import { ActivityTypeIcon, activityTypeColor as TYPE_COLOR } from "@/features/activities/activity-type";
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

export function CalendarView({
  events,
  view,
  anchor,
  timezone,
  owners,
  assignable,
  people,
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
  people?: Option[];
  who: "mine" | "team";
  filters: { type: string | null; owner: string | null } | null;
  canCreate: boolean;
}) {
  const t = useTranslations("calendar");
  const tf = useTranslations("workspaceCalendarFilters");
  const controls = useTranslations("common");
  const ta = useTranslations("activities");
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
        "flex min-w-0 gap-1 rounded border px-1.5 py-0.5 text-2xs hover:brightness-95",
        TYPE_COLOR[e.type] ?? TYPE_COLOR.task,
        e.status === "completed" && "border-border bg-transparent text-muted line-through",
      )}
      title={`${e.title} · ${e.invited ? t("invited") : tt(e.type as "task")}${e.invited && e.owner ? ` · ${e.owner}` : ""}`}
    >
      {!e.allDay ? <span className="tabular shrink-0">{time(e.start)}</span> : null}
      <bdi className="min-w-0 truncate">{e.title}</bdi>
    </EventLink>
  );
  const dayName = (day: string, weekday: "long" | "short" = "long") =>
    new Intl.DateTimeFormat(intlLocale, { weekday, day: "numeric", month: "short", timeZone: "UTC" }).format(
      new Date(`${day}T12:00:00Z`),
    );
  /** Days with their events in full. The agenda view, and what a phone shows under the month. */
  const agenda = (keys: string[], limit?: number) => (
    <ol className="divide-y divide-border">
      {keys.map((k) => {
        const list = byDay.get(k) ?? [];
        return (
          <li key={k} className="grid gap-2 px-4 py-4 sm:grid-cols-[11rem_1fr]">
            <p className={cn("text-sm font-semibold", k === today && "text-primary")}>
              {dayName(k)}
              {k === today ? <span className="ms-2 text-xs font-medium">{t("today")}</span> : null}
            </p>
            <ul className="min-w-0 space-y-1">
              {list.slice(0, limit).map((e) => (
                <li key={e.id}>
                  <EventLink
                    href={e.href}
                    className={cn(
                      "flex min-w-0 items-center gap-3 rounded-lg px-2 py-1.5 text-sm",
                      e.href && "hover:bg-surface-muted",
                    )}
                  >
                    <ActivityTypeIcon type={e.type} />
                    <span className="min-w-0 flex-1">
                      <span className={cn("block truncate font-medium", e.status === "completed" && "text-muted")}>
                        <bdi
                          className={cn(
                            "inline-block max-w-full truncate align-bottom",
                            e.status === "completed" && "line-through",
                          )}
                        >
                          {e.title}
                        </bdi>
                      </span>
                      <span className="block truncate text-xs text-muted">
                        {e.allDay ? ta("allDay") : time(e.start)} · {e.invited ? t("invited") : tt(e.type as "task")}
                        {e.owner ? " · " + e.owner : ""}
                      </span>
                    </span>
                  </EventLink>
                </li>
              ))}
              {limit && list.length > limit ? (
                <li>
                  <Button variant="ghost" size="sm" onClick={() => go({ view: "day", date: k })}>
                    {t("more", { count: list.length - limit })}
                  </Button>
                </li>
              ) : null}
            </ul>
          </li>
        );
      })}
    </ol>
  );

  let body: React.ReactNode;
  if (view === "month") {
    const days = calendarVisibleDays(anchor, view);
    const weeks = Array.from({ length: Math.ceil(days.length / 7) }, (_, i) => days.slice(i * 7, i * 7 + 7));
    const busy = days.filter((d) => d.slice(0, 7) === anchor.slice(0, 7) && byDay.has(d));
    body = (
      <>
        <div role="table" aria-label={title}>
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
          {weeks.map((week) => (
            <div key={week[0]} role="row" className="grid grid-cols-7">
              {week.map((d) => {
                const list = byDay.get(d) ?? [];
                const inMonth = d.slice(0, 7) === anchor.slice(0, 7);
                return (
                  <div
                    key={d}
                    role="cell"
                    className={cn(
                      "min-w-0 border-e border-b border-border p-1 last:border-e-0 sm:min-h-28",
                      !inMonth && "bg-surface-muted/40",
                    )}
                  >
                    <button
                      type="button"
                      onClick={() => go({ view: "day", date: d })}
                      className={cn(
                        "flex size-9 cursor-pointer items-center justify-center rounded-full text-xs max-sm:mx-auto sm:mb-1 sm:size-7",
                        d === today
                          ? "bg-primary font-semibold text-primary-foreground"
                          : inMonth
                            ? "text-foreground hover:bg-surface-muted"
                            : "text-muted hover:bg-surface-muted",
                      )}
                      aria-current={d === today ? "date" : undefined}
                      aria-label={`${dayName(d)}, ${t("eventCount", { count: list.length })}`}
                    >
                      {Number(d.slice(8))}
                    </button>
                    <div className="flex h-2 justify-center gap-0.5 sm:hidden" aria-hidden>
                      {list.slice(0, 3).map((e) => (
                        <span key={e.id} className="size-1.5 rounded-full bg-action" />
                      ))}
                    </div>
                    <div className="space-y-0.5 max-sm:hidden">
                      {list.slice(0, 3).map((e) => (
                        <EventChip key={e.id} e={e} />
                      ))}
                      {list.length > 3 ? (
                        <button
                          type="button"
                          className="min-h-6 cursor-pointer px-1 text-2xs font-medium text-muted hover:text-foreground"
                          onClick={() => go({ view: "day", date: d })}
                        >
                          {t("more", { count: list.length - 3 })}
                        </button>
                      ) : null}
                    </div>
                  </div>
                );
              })}
            </div>
          ))}
        </div>
        {busy.length ? <div className="sm:hidden">{agenda(busy, 3)}</div> : null}
      </>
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
          <section
            key={d}
            className="min-w-0 p-3 max-md:border-b max-md:border-border md:min-h-64 md:p-2"
            aria-label={dayName(d)}
          >
            <h3 className={cn("mb-2 text-xs font-semibold", d === today ? "text-primary" : "text-muted")}>
              {dayName(d, "short")}
            </h3>
            <div className="space-y-1">
              {(byDay.get(d) ?? []).map((e) => (
                <EventLink
                  key={e.id}
                  href={e.href}
                  className={cn(
                    "block rounded-md border px-2 py-1.5 text-xs",
                    TYPE_COLOR[e.type] ?? TYPE_COLOR.task,
                    e.status === "completed" && "border-border bg-transparent text-muted line-through",
                  )}
                >
                  <span className="block font-medium break-words">
                    <bdi>{e.title}</bdi>
                  </span>
                  <span className="tabular">
                    {e.allDay ? ta("allDay") : `${time(e.start)}${e.end ? ` – ${time(e.end)}` : ""}`} ·{" "}
                    {e.invited ? t("invited") : tt(e.type as "task")}
                    {e.owner ? ` · ${e.owner}` : ""}
                  </span>
                </EventLink>
              ))}
              {(byDay.get(d) ?? []).length ? null : view === "day" ? (
                <EmptyState title={t("noEvents")} />
              ) : (
                <p className="text-xs text-muted md:sr-only">{t("eventCount", { count: 0 })}</p>
              )}
            </div>
          </section>
        ))}
      </div>
    );
  } else {
    const keys = [...byDay.keys()].filter((k) => k >= anchor).sort();
    body = keys.length === 0 ? <EmptyState title={t("noEvents")} /> : agenda(keys);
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
        <h2 className="text-lg font-semibold" aria-live="polite">
          {title}
        </h2>
        {canCreate ? (
          <Button className="ms-auto" onClick={() => setCreating(true)}>
            <Plus />
            {t("newEvent")}
          </Button>
        ) : null}
      </div>
      <div className="flex flex-wrap items-center gap-2 border-b border-border px-4 py-3">
        <SegmentedGroup label={t("viewLabel")}>
          {(["month", "week", "day", "agenda"] as const).map((v) => (
            <Segment key={v} active={view === v} className="h-9" onClick={() => go({ view: v })}>
              {t(v)}
            </Segment>
          ))}
        </SegmentedGroup>
        <SegmentedGroup label={t("whoLabel")}>
          {(["mine", "team"] as const).map((w) => (
            <Segment
              key={w}
              active={(params.get("who") ?? "mine") === w}
              className="h-9"
              onClick={() => go({ who: w, owner: "all" })}
            >
              {w === "mine" ? t("myCalendar") : t("teamCalendar")}
            </Segment>
          ))}
        </SegmentedGroup>
        <div className="flex min-w-0 flex-wrap items-center gap-2 max-sm:w-full sm:ms-auto">
          <Select
            className="min-w-36 max-sm:flex-1"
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
              className="min-w-40 max-sm:flex-1"
              aria-label={tf("owner")}
              value={filters?.owner ?? "all"}
              onChange={(event) => go({ owner: event.target.value })}
              options={[{ value: "all", label: tf("allOwners") }, ...owners]}
            />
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
      {body}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-border px-4 py-3 text-xs text-muted">
        <ul aria-label={tf("type")} className="flex flex-wrap gap-x-4 gap-y-2">
          {ACTIVITY_TYPES.filter((type) => events.some((e) => e.type === type)).map((type) => (
            <li key={type} className="flex items-center gap-1.5">
              <ActivityTypeIcon type={type} className="size-5 rounded-md [&_svg]:size-3" />
              {tt(type)}
            </li>
          ))}
        </ul>
        <p className="ms-auto">{t("timezoneNote", { timezone })}</p>
      </div>
      <ActivityForm
        calendarTimezone={timezone}
        open={creating}
        onOpenChange={setCreating}
        owners={assignable}
        people={people}
        defaults={{ type: "meeting" }}
      />
    </div>
  );
}
