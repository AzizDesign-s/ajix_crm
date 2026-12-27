import { describe, expect, it } from "vitest";
import { workspaceDashboardLeaderboard } from "@/features/dashboard/workspace-dashboard-leaderboard-model";

const first = {
  owner_id: "219a8a4e-2137-43b9-a021-a361092ac733",
  name: "Synthetic A",
  won_count: 2,
  won_value: "9007199254740993.25",
  rank: 1,
};
const second = {
  owner_id: "219a8a4e-2137-43b9-a021-a361092ac734",
  name: "Synthetic B",
  won_count: 1,
  won_value: "9007199254740993.25",
  rank: 1,
};
const third = {
  owner_id: "219a8a4e-2137-43b9-a021-a361092ac735",
  name: "Synthetic C",
  won_count: 1,
  won_value: "9007199254740993.24",
  rank: 2,
};

describe("ranked dashboard leaderboard model", () => {
  it("requires explicit available status, scope and exact ranked rows, even on old dashboard schemas", () => {
    const data = { leaderboard_available: true, leaderboard_scope: "team", leaderboard: [first, second, third] };
    expect(workspaceDashboardLeaderboard(data)).toEqual({ scope: "team", rows: [first, second, third] });
    expect(workspaceDashboardLeaderboard({ ...data, leaderboard: [] })).toEqual({ scope: "team", rows: [] });
    expect(workspaceDashboardLeaderboard({ leaderboard: [first] })).toBeNull();
    expect(workspaceDashboardLeaderboard({ ...data, leaderboard_available: false })).toBeNull();
    expect(workspaceDashboardLeaderboard({ ...data, leaderboard_scope: "own" })).toBeNull();
  });
  it("rejects false rank, inexact numeric data, duplicates and out-of-order results", () => {
    const data = { leaderboard_available: true, leaderboard_scope: "all" };
    expect(workspaceDashboardLeaderboard({ ...data, leaderboard: [first, { ...second, rank: 2 }] })).toBeNull();
    expect(
      workspaceDashboardLeaderboard({ ...data, leaderboard: [{ ...first, won_value: 9007199254740993 }] }),
    ).toBeNull();
    expect(workspaceDashboardLeaderboard({ ...data, leaderboard: [first, first] })).toBeNull();
    expect(
      workspaceDashboardLeaderboard({
        ...data,
        leaderboard: [
          { ...third, rank: 1 },
          { ...first, rank: 2 },
        ],
      }),
    ).toBeNull();
  });
});
