import { expect, it } from "vitest";
import { activityAudience, activityLens } from "@/features/activities/task-view";
import {
  verifiedWorkloadCount,
  workloadFilter,
  workloadKinds,
  workloadLens,
} from "@/features/activities/task-workload";

it("uses each identical workload lens for its count and drill-down", () => {
  const now = new Date("2026-12-22T10:00:00Z");
  for (const kind of workloadKinds) {
    const { due, status } = workloadFilter(kind);
    expect(workloadLens(kind, "Asia/Dubai", now)).toEqual(
      activityLens(due ?? undefined, status ?? undefined, "Asia/Dubai", now),
    );
  }
  expect(workloadLens("total", "Asia/Dubai", now).statuses).toEqual([]);
  expect(workloadLens("open", "Asia/Dubai", now).statuses).toEqual(["open", "in_progress"]);
  expect(workloadLens("completed", "Asia/Dubai", now).statuses).toEqual(["completed"]);
  expect(workloadLens("overdue", "Asia/Dubai", now).before).toBe("2026-12-21T20:00:00.000Z");
});

it("does not widen team and owner scopes when the requested audience is unauthorized", () => {
  expect(activityAudience("all", "own", true)).toBe("mine");
  expect(activityAudience("all", "team", true)).toBe("mine");
  expect(activityAudience("team", "all", false)).toBe("mine");
  expect(activityAudience("team", "team", true)).toBe("team");
});

it("distinguishes a valid zero from missing, malformed and failed totals", () => {
  expect(verifiedWorkloadCount({ count: 0, error: null })).toBe(0);
  expect(verifiedWorkloadCount({ count: null, error: null })).toBeNull();
  expect(verifiedWorkloadCount({ count: 3, error: { code: "denied" } })).toBeNull();
  expect(verifiedWorkloadCount({ count: -3, error: null })).toBeNull();
});
