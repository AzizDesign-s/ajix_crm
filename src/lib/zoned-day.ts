/** The calendar day of an instant in a time zone, as YYYY-MM-DD. */
export function zonedDate(instant: string | Date, timezone: string) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: timezone, dateStyle: "short" }).format(new Date(instant));
}

function offsetAt(instant: number, timezone: string) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", {
      timeZone: timezone,
      hourCycle: "h23",
      year: "numeric",
      month: "numeric",
      day: "numeric",
      hour: "numeric",
      minute: "numeric",
      second: "numeric",
    })
      .formatToParts(instant)
      .map((part) => [part.type, Number(part.value)]),
  );
  const local = Date.UTC(parts.year!, parts.month! - 1, parts.day, parts.hour, parts.minute, parts.second);
  return local - Math.floor(instant / 1000) * 1000;
}

/** The instant a calendar day starts in a time zone, moved by whole days when asked. */
export function zonedDayStart(date: string, timezone: string, addDays = 0) {
  const wall = Date.parse(date + "T00:00:00Z") + addDays * 86_400_000;
  if (timezone === "UTC") return wall;
  // The second pass settles days on which the clock changes.
  return wall - offsetAt(wall - offsetAt(wall, timezone), timezone);
}
