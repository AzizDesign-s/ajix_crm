import { calendarAddDays, calendarDay, calendarDayStart } from "@/features/calendar/calendar-time";

/** UTC bounds for the organization's calendar date; handles DST and non-hour offsets. */
export function myDayBounds(timezone: string, now = new Date(), dayOffset = 0) {
  const day = calendarAddDays(calendarDay(now, timezone), dayOffset);
  const boundary = (offset: number) => calendarDayStart(calendarAddDays(day, offset), timezone).toISOString();
  return { day, start: boundary(0), end: boundary(1) };
}

export function upcomingDeadlineBounds(timezone: string, range: "tomorrow" | "week", now = new Date()) {
  const tomorrow = myDayBounds(timezone, now, 1);
  return {
    start: tomorrow.start,
    end: range === "tomorrow" ? tomorrow.end : myDayBounds(timezone, now, 8).start,
  };
}

/** Recent changes in the current and previous six workspace calendar days. */
export function recentActivityBounds(timezone: string, now = new Date()) {
  return { start: myDayBounds(timezone, now, -6).start, end: now.toISOString() };
}

/** Greeting for the workspace's local time of day. */
export function dayGreeting(timezone: string, now: Date): "morning" | "afternoon" | "evening" {
  const hour = Number(
    new Intl.DateTimeFormat("en-GB", { hour: "2-digit", hourCycle: "h23", timeZone: timezone }).format(now),
  );
  return hour >= 4 && hour < 12 ? "morning" : hour >= 12 && hour < 17 ? "afternoon" : "evening";
}
