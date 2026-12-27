import { expect, it } from "vitest";
import { billingSummary, discovery, selectRestrictedWorkspace } from "@/features/restricted/model";
it("only selects discovered workspaces and strips unrelated CRM data", () => {
  const row = {
    organization_id: "00000000-0000-4000-8000-000000000001",
    name: "Synthetic workspace",
    license_key: "lite",
    subscription_id: "00000000-0000-4000-8000-000000000002",
    can_update_tasks: true,
  };
  const list = discovery.parse([{ ...row, crm_email: "not shown" }]);
  expect(list).toEqual([row]);
  expect(selectRestrictedWorkspace(list, row.organization_id)).toEqual(row);
  expect(selectRestrictedWorkspace(list, "00000000-0000-4000-8000-000000000003")).toBeUndefined();
  expect(selectRestrictedWorkspace(list, [row.organization_id])).toBeUndefined();
  expect(selectRestrictedWorkspace(list, undefined)).toEqual(row);
  expect(discovery.safeParse([{ ...row, license_key: "full" }]).success).toBe(false);
});

it("retains only authorized billing summary fields including trial, grace and storage", () => {
  const sample = {
    subscription_id: "00000000-0000-4000-8000-000000000002",
    status: "grace",
    billing_cycle: "monthly",
    currency: "AED",
    plan_name: "Synthetic plan",
    plan_version: 1,
    current_period_end: "2026-12-20T00:00:00Z",
    trial_ends_at: null,
    grace_ends_at: "2027-01-03T00:00:00Z",
    storage_used_bytes: 12,
    storage_limit_mb: 5,
    active_full_seats: 2,
    effective_full_seat_limit: 5,
    invoices: [],
  };
  expect(billingSummary.parse({ ...sample, private_note: "not shown" })).toEqual(sample);
  expect(billingSummary.safeParse({ ...sample, storage_used_bytes: -1 }).success).toBe(false);
});
