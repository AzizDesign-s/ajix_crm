import { describe, expect, it } from "vitest";
import { employeeWorkload, employeePendingTasksHref } from "@/features/team/workspace-employee-workload-model";
describe("employee task workload display", () => {
  it("preserves zero totals and unavailable individual metrics", () => {
    expect(employeeWorkload.parse({ scope: "own", pending: 0, overdue: null, completed: 0 })).toEqual({
      scope: "own",
      pending: 0,
      overdue: null,
      completed: 0,
    });
  });
  it("accepts manager workload counts and rejects negative totals", () => {
    expect(employeeWorkload.safeParse({ scope: "manager", pending: 3, overdue: 1, completed: 7 }).success).toBe(true);
    expect(employeeWorkload.safeParse({ scope: "manager", pending: -1, overdue: 1, completed: 0 }).success).toBe(false);
  });
});

describe("employee pending task navigation", () => {
  const viewerId = "10000000-0000-4000-8000-000000000001";
  const user_id = "10000000-0000-4000-8000-000000000002";
  const params = {
    workload: { scope: "manager", pending: 3, overdue: null, completed: null },
    viewerId,
    viewerTeamId: "team-a",
    employee: { user_id, team_id: "team-a" },
  };
  it("links only to the actual visible activity scope and selected employee", () => {
    expect(employeePendingTasksHref({ ...params, readScope: "team" })).toContain("who=team&owner=" + user_id);
    expect(employeePendingTasksHref({ ...params, readScope: "all" })).toContain("who=all&owner=" + user_id);
    expect(
      employeePendingTasksHref({ ...params, readScope: "own", employee: { user_id: viewerId, team_id: null } }),
    ).toContain("who=mine");
  });
  it("omits a link when no current matching scope or valid workload exists", () => {
    expect(employeePendingTasksHref({ ...params, readScope: "own" })).toBeNull();
    expect(
      employeePendingTasksHref({ ...params, readScope: "team", employee: { user_id, team_id: "other" } }),
    ).toBeNull();
    expect(employeePendingTasksHref({ ...params, readScope: "all", workload: null })).toBeNull();
  });
});
