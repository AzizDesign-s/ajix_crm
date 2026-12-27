import { expect, test } from "vitest";
import { employeeRecordSummary, employeeAssignedHref } from "@/features/team/workspace-employee-record-summary-model";
const me = "11111111-1111-4111-8111-111111111111",
  peer = "22222222-2222-4222-8222-222222222222";
const target = { user_id: peer, team_id: "team" };
test("assigned links preserve own/team/all audience and never show unrelated employee links", () => {
  expect(employeeAssignedHref("leads", me, "team", "all", target)).toBe(`/app/leads?owner=${peer}`);
  expect(employeeAssignedHref("activities", me, "team", "team", target)).toBe(`/app/activities?who=team&owner=${peer}`);
  expect(employeeAssignedHref("activities", me, null, "own", { user_id: me, team_id: null })).toBe(
    "/app/activities?who=mine",
  );
  expect(employeeAssignedHref("companies", me, "different", "team", target)).toBeNull();
  expect(employeeAssignedHref("deals", me, "team", "own", target)).toBeNull();
  expect(employeeAssignedHref("leads", me, "team", "all", null)).toBeNull();
});
test("missing metrics are not fabricated as zero", () => {
  const raw = {
    scope: "manager",
    assigned: { leads: 0, contacts: null, companies: null, deals: 2, quotations: null, activities: 5 },
    performance: { new_leads: 0, won_deals: null, completed_tasks: 1, completed_followups: 0 },
  };
  expect(employeeRecordSummary.safeParse(raw).success).toBe(true);
  expect(employeeRecordSummary.safeParse({ ...raw, assigned: { ...raw.assigned, leads: -1 } }).success).toBe(false);
  expect(employeeRecordSummary.safeParse(null).success).toBe(false);
});
