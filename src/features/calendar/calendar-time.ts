export function calendarDay(date: Date, timeZone: string) {
  return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(date);
}
export function validCalendarDay(date?: string) {
  if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date) || date < "1900-01-01" || date > "2099-12-31") return false;
  const parsed = new Date(date + "T00:00:00Z");
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === date;
}
export function calendarAddDays(day: string, days: number) {
  const date = new Date(day + "T12:00:00Z");
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}
// Find the first instant of the civil date; skipped civil dates resolve to the next available date.
export function calendarDayStart(day: string, zone: string) {
  const utc = Date.parse(day + "T00:00:00Z");
  let low = utc - 36 * 3600000;
  let high = utc + 36 * 3600000;
  while (high - low > 1) {
    const mid = Math.floor((high + low) / 2);
    if (calendarDay(new Date(mid), zone) < day) low = mid;
    else high = mid;
  }
  return new Date(high);
}
export function calendarVisibleDays(anchor: string, view: "month" | "week" | "day" | "agenda") {
  const base = view === "month" ? anchor.slice(0, 7) + "-01" : anchor;
  const offset = view === "month" || view === "week" ? (new Date(base + "T12:00:00Z").getUTCDay() + 6) % 7 : 0;
  const first = calendarAddDays(base, -offset);
  const length = view === "month" ? 42 : view === "week" ? 7 : view === "agenda" ? 30 : 1;
  return Array.from({ length }, (_, index) => calendarAddDays(first, index));
}
export function eventCalendarDays(start: string, end: string | null, visible: readonly string[], zone: string) {
  const from = Date.parse(start);
  if (!Number.isFinite(from)) return [];
  const until = end ? Date.parse(end) : from;
  const first = calendarDay(new Date(from), zone);
  const last = until > from ? calendarDay(new Date(until - 1), zone) : first;
  return visible.filter((day) => day >= first && day <= last);
}

// Converts a wall-clock datetime from the calendar's workspace timezone, not the device.
// Gaps and repeated (ambiguous) times require a different time from the user.
export function calendarWallTime(value: string, zone: string): string | null {
  const match = /^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(value);
  if (
    !match ||
    !validCalendarDay(match[1]) ||
    Number(match[2]) > 23 ||
    Number(match[3]) > 59 ||
    Number(match[4] ?? 0) > 59
  )
    return null;
  const wall = match[1] + "T" + match[2] + ":" + match[3] + ":" + (match[4] ?? "00");
  const nominal = Date.parse(wall + "Z");
  const format = new Intl.DateTimeFormat("sv-SE", {
    timeZone: zone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  });
  const local = (ms: number) => format.format(new Date(ms)).replace(" ", "T");
  const matches = new Set<number>();
  for (const hour of [-36, -12, 0, 12, 36]) {
    const sample = nominal + hour * 3600000;
    const offset = Date.parse(local(sample) + "Z") - sample;
    const actual = nominal - offset;
    if (Number.isFinite(actual) && local(actual) === wall) matches.add(actual);
  }
  return matches.size === 1 ? new Date([...matches][0]!).toISOString() : null;
}
