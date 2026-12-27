import { expect, test } from "vitest";
import { relatedActivityTime } from "@/features/activities/related-activity-time";

test("uses workspace timezone for follow-ups and reminders irrespective of device", () => {
  const expected = { ok: true, due_at: "2027-01-03T05:30:00.000Z", start_at: null, end_at: null };
  expect(relatedActivityTime("2027-01-03T09:30", "Asia/Dubai", "follow_up")).toEqual(expected);
  expect(relatedActivityTime("2027-01-03T09:30", "Asia/Dubai", "reminder")).toEqual(expected);
});
test("uses exact meeting start and preserves the existing one-hour duration", () => {
  expect(relatedActivityTime("2027-01-03T09:30", "Asia/Dubai", "meeting")).toEqual({
    ok: true,
    due_at: null,
    start_at: "2027-01-03T05:30:00.000Z",
    end_at: "2027-01-03T06:30:00.000Z",
  });
});
test("does not silently shift invalid, missing-zone or DST-ambiguous times", () => {
  expect(relatedActivityTime("2026-03-08T02:30", "America/New_York", "reminder")).toEqual({ ok: false });
  expect(relatedActivityTime("2026-11-01T01:30", "America/New_York", "follow_up")).toEqual({ ok: false });
  expect(relatedActivityTime("2027-01-03T09:30", "Not/AZone", "follow_up")).toEqual({ ok: false });
  expect(relatedActivityTime("", "Asia/Dubai", "task")).toEqual({
    ok: true,
    due_at: null,
    start_at: null,
    end_at: null,
  });
});
