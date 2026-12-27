import { expect, it } from "vitest";
import { calendarFilters, activityCalendarHref } from "@/features/calendar/calendar-filters";
it("only permits known activity and authorized owner filters", () => {
  expect(calendarFilters("meeting", "member-a", "team", ["member-a"])).toEqual({ type: "meeting", owner: "member-a" });
  expect(calendarFilters("", "forged", "team", ["member-a"])).toBeNull();
  expect(calendarFilters("bogus", undefined, "mine", [])).toBeNull();
  expect(calendarFilters(["meeting", "call"], "all", "team", [])).toBeNull();
  expect(calendarFilters("task", "forged", "mine", [])).toEqual({ type: "task", owner: null });
  expect(activityCalendarHref("id")).toBe("/app/activities/id");
});
