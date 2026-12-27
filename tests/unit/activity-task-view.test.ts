import { describe, expect, it } from "vitest";
import {
  activityAudience,
  activityCreatedByMe,
  activityLens,
  activityPriorityFilter,
  verifiedActivityTeam,
} from "@/features/activities/task-view";
const now = new Date("2026-12-22T13:00:00Z");

describe("workspace task views", () => {
  it("prevents broadening personal or team record scope", () => {
    expect(activityAudience("all", "own", true)).toBe("mine");
    expect(activityAudience("all", "team", true)).toBe("mine");
    expect(activityAudience("team", "team", true)).toBe("team");
    expect(activityAudience("team", "all", false)).toBe("mine");
    expect(verifiedActivityTeam(new Set(["member"]), "outsider")).toBe(false);
  });
  it("separates previous days, today, the following seven days and completed", () => {
    expect(activityLens("overdue", undefined, "Asia/Dubai", now)).toMatchObject({
      before: "2026-12-21T20:00:00.000Z",
      statuses: ["open", "in_progress"],
    });
    expect(activityLens("today", undefined, "Asia/Dubai", now)).toMatchObject({
      from: "2026-12-21T20:00:00.000Z",
      before: "2026-12-22T20:00:00.000Z",
    });
    expect(activityLens("week", undefined, "Asia/Dubai", now)).toMatchObject({
      from: "2026-12-22T20:00:00.000Z",
      before: "2026-12-29T20:00:00.000Z",
    });
    expect(activityLens("completed", "open", "Asia/Dubai", now).statuses).toEqual(["completed"]);
  });
});

it("keeps tomorrow and undated pending work distinct", () => {
  expect(activityLens("tomorrow", "completed", "Asia/Dubai", now)).toEqual({
    active: "tomorrow",
    from: "2026-12-22T20:00:00.000Z",
    before: "2026-12-23T20:00:00.000Z",
    statuses: ["open", "in_progress"],
  });
  expect(activityLens("no-date", "completed", "Asia/Dubai", now)).toEqual({
    active: "no-date",
    withoutDueDate: true,
    statuses: ["open", "in_progress"],
  });
});

it("accepts only known CRM activity priorities", () => {
  expect(activityPriorityFilter("urgent")).toBe("urgent");
  expect(activityPriorityFilter("medium")).toBe("medium");
  expect(activityPriorityFilter("all")).toBeUndefined();
  expect(activityPriorityFilter("invalid")).toBeUndefined();
});

it("offers created-by-me only for task views with an available creator field", () => {
  expect(activityCreatedByMe("me", true, true)).toBe(true);
  expect(activityCreatedByMe(undefined, true, true)).toBe(false);
  expect(activityCreatedByMe("all", true, true)).toBe(false);
  expect(activityCreatedByMe("me", false, true)).toBe(false);
  expect(activityCreatedByMe("me", true, false)).toBe(false);
});

it("uses the actual completion timestamp rather than a due date for completed-today", () => {
  expect(activityLens("completed-today", "open", "Asia/Dubai", now)).toEqual({
    active: "completed-today",
    completedFrom: "2026-12-21T20:00:00.000Z",
    completedBefore: "2026-12-22T20:00:00.000Z",
    statuses: ["completed"],
  });
});
