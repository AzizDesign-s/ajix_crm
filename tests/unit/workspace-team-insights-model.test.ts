import { expect, it } from "vitest";
import {
  teamInsightsAccess,
  permittedInsightUnits,
  teamInsightSelection,
} from "@/features/team/workspace-team-insights-model";
import type { WorkspaceContext } from "@/lib/permissions";
const team = "da736039-85d6-4e55-b1b9-c0380460afc5",
  department = "fb308c6e-d028-42e2-a5c2-a32f87800224";
const ctx = {
  role: { is_superuser: false },
  membership: { team_id: team },
  modules: ["team", "activities", "reports", "deals"],
  accessLevel: "write",
  permissions: { "team.read": "team", "activities.read": "team", "reports.read": "all", "deals.read": "all" },
  fieldPermissions: [],
} as unknown as WorkspaceContext;
const options = [
  { kind: "team" as const, id: team, name: "Team" },
  { kind: "department" as const, id: department, name: "Department" },
];
it("derives options from authorized units, never broadens own-team scope", () => {
  expect(teamInsightsAccess(ctx)).toBe(true);
  expect(permittedInsightUnits(ctx, options)).toEqual([options[0]]);
  const owner = {
    ...ctx,
    permissions: { "team.read": "all", "activities.read": "all", "reports.read": "all", "deals.read": "all" },
  } as WorkspaceContext;
  expect(permittedInsightUnits(owner, options)).toHaveLength(2);
  expect(teamInsightsAccess({ ...ctx, permissions: { "activities.read": "team" } })).toBe(false);
});
it("refuses unpermitted or malformed explicit filters instead of falling back to all", () => {
  expect(teamInsightSelection(undefined, options)).toEqual({ status: "all" });
  expect(teamInsightSelection("team:" + team, options)).toMatchObject({ status: "selected", unit: { id: team } });
  expect(teamInsightSelection("department:" + department, [options[0]!])).toEqual({ status: "invalid" });
  expect(teamInsightSelection(["team:" + team, "department:" + department], options)).toEqual({ status: "invalid" });
  expect(teamInsightSelection("team:wrong", options)).toEqual({ status: "invalid" });
});
