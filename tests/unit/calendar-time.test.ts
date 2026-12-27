import { expect, test } from "vitest";
import {
  calendarWallTime,
  calendarDayStart,
  calendarVisibleDays,
  eventCalendarDays,
  validCalendarDay,
} from "@/features/calendar/calendar-time";

test("uses local midnight in Dubai and across DST", () => {
  expect(calendarDayStart("2026-12-22", "Asia/Dubai").toISOString()).toBe("2026-12-21T20:00:00.000Z");
  const day = calendarDayStart("2026-03-08", "America/New_York");
  const next = calendarDayStart("2026-03-09", "America/New_York");
  expect(next.getTime() - day.getTime()).toBe(23 * 3600000);
});
test("assigns ongoing events across visible local days without including an exclusive midnight end", () => {
  const days = calendarVisibleDays("2026-12-21", "week");
  expect(days[0]).toBe("2026-12-21");
  expect(eventCalendarDays("2026-12-20T18:00:00Z", "2026-12-22T20:00:00Z", days, "Asia/Dubai")).toEqual([
    "2026-12-21",
    "2026-12-22",
  ]);
  expect(validCalendarDay("2026-02-31")).toBe(false);
  expect(validCalendarDay("2024-02-29")).toBe(true);
});
test("converts workspace wall time and rejects skipped or repeated DST times", () => {
  expect(calendarWallTime("2026-12-22T09:30", "Asia/Dubai")).toBe("2026-12-22T05:30:00.000Z");
  expect(calendarWallTime("2026-03-08T02:30", "America/New_York")).toBeNull();
  expect(calendarWallTime("2026-11-01T01:30", "America/New_York")).toBeNull();
});
