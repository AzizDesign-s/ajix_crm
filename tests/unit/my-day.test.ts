import { describe, expect, it } from "vitest";
import { myDayBounds, recentActivityBounds, upcomingDeadlineBounds } from "@/features/activities/my-day";
describe("My Day local boundaries", () => {
  it("includes Dubai midnight in the new local day", () => {
    expect(myDayBounds("Asia/Dubai", new Date("2026-12-21T20:00:00Z"))).toEqual({
      day: "2026-12-22",
      start: "2026-12-21T20:00:00.000Z",
      end: "2026-12-22T20:00:00.000Z",
    });
  });
  it("bounds a DST transition by local days rather than 24 hours", () => {
    expect(myDayBounds("America/New_York", new Date("2026-03-08T15:00:00Z"))).toEqual({
      day: "2026-03-08",
      start: "2026-03-08T05:00:00.000Z",
      end: "2026-03-09T04:00:00.000Z",
    });
  });
});

it("upcoming uses tomorrow through seven complete local civil days, including DST", () => {
  const now = new Date("2026-03-07T20:00:00Z");
  expect(upcomingDeadlineBounds("America/New_York", "tomorrow", now)).toEqual({
    start: "2026-03-08T05:00:00.000Z",
    end: "2026-03-09T04:00:00.000Z",
  });
  expect(upcomingDeadlineBounds("America/New_York", "week", now)).toEqual({
    start: "2026-03-08T05:00:00.000Z",
    end: "2026-03-15T04:00:00.000Z",
  });
});

it("recent activity bounds include six previous local dates and stop at now", () => {
  expect(recentActivityBounds("Asia/Dubai", new Date("2026-12-24T07:00:00Z"))).toEqual({
    start: "2026-12-17T20:00:00.000Z",
    end: "2026-12-24T07:00:00.000Z",
  });
  expect(recentActivityBounds("America/New_York", new Date("2026-03-09T15:00:00Z"))).toEqual({
    start: "2026-03-03T05:00:00.000Z",
    end: "2026-03-09T15:00:00.000Z",
  });
});
