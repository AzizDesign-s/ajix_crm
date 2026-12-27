import { calendarWallTime } from "@/features/calendar/calendar-time";

/** Related-record forms display workspace time, never the browser device's timezone. */
export function relatedActivityTime(value: FormDataEntryValue | null, timezone: string, type: string) {
  let at: string | null = null;
  if (value !== null && value !== "") {
    if (typeof value !== "string") return { ok: false } as const;
    try {
      at = calendarWallTime(value, timezone);
    } catch {
      return { ok: false } as const;
    }
    if (!at) return { ok: false } as const;
  }
  return {
    ok: true,
    due_at: type === "meeting" ? null : at,
    start_at: type === "meeting" ? at : null,
    end_at: type === "meeting" && at ? new Date(Date.parse(at) + 3600000).toISOString() : null,
  } as const;
}
