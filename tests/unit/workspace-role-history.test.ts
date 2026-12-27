import { describe, expect, it } from "vitest";
import {
  ROLE_HISTORY_LIMIT,
  roleGrantDelta,
  roleFieldDelta,
  roleHistoryScope,
  roleHistorySnapshot,
} from "@/features/roles/workspace-role-history-model";
import type { WorkspaceContext } from "@/lib/permissions";
const org = "11111111-1111-4111-8111-111111111111";
const role = "22222222-2222-4222-8222-222222222222";
const context = {
  organization: { id: org },
  role: { is_superuser: false },
  accessLevel: "read",
  modules: ["roles", "settings"],
  permissions: { "roles.read": "all", "audit.read": "all" },
} as unknown as WorkspaceContext;

describe("direct role audit history", () => {
  it("requires an authorized current organization and role plus both permissions", () => {
    expect(roleHistoryScope(context, role)).toEqual({ organizationId: org, roleId: role });
    expect(roleHistoryScope(context, "new")).toBeNull();
    expect(roleHistoryScope({ ...context, permissions: { "roles.read": "all" } }, role)).toBeNull();
    expect(roleHistoryScope({ ...context, permissions: { "audit.read": "all" } }, role)).toBeNull();
    expect(roleHistoryScope({ ...context, accessLevel: "none" }, role)).toBeNull();
  });
  it("keeps only metadata and accurately marks the latest-row limit", () => {
    const event = {
      id: role,
      action: "organization_roles.update",
      actor_id: null,
      actor_type: "system",
      created_at: "2026-12-25T10:00:00+00:00",
      changes: { sensitive: true },
    };
    expect(roleHistorySnapshot([])).toEqual({ rows: [], limited: false });
    expect(roleHistorySnapshot([event])).toEqual({
      rows: [{ id: role, action: event.action, actor_id: null, actor_type: "system", created_at: event.created_at }],
      limited: false,
    });
    expect(roleHistorySnapshot(Array(ROLE_HISTORY_LIMIT + 1).fill(event))).toMatchObject({ limited: true });
    expect(roleHistorySnapshot(Array(ROLE_HISTORY_LIMIT + 1).fill(event))?.rows).toHaveLength(ROLE_HISTORY_LIMIT);
    expect(roleHistorySnapshot([{ ...event, actor_type: "unknown" }])).toBeNull();
  });
  it("accepts only actual typed permission scope deltas, not arbitrary audit payloads", () => {
    expect(
      roleGrantDelta({
        permission_scopes: { "leads.read": { from: "own", to: "team" }, "contacts.read": { from: null, to: "own" } },
      }),
    ).toEqual([
      ["contacts.read", { from: null, to: "own" }],
      ["leads.read", { from: "own", to: "team" }],
    ]);
    expect(roleGrantDelta({ permission_scopes: { "leads.read": { from: "all", to: "all" } } })).toBeNull();
    expect(roleGrantDelta({ permission_scopes: { "leads.read": { from: "secret", to: "own" } } })).toBeNull();
    expect(roleGrantDelta({ unrelated: { token: "not a role delta" } })).toBeNull();
  });

  it("accepts only actual typed field access deltas and rejects values or unrelated metadata", () => {
    expect(
      roleFieldDelta({
        field_access: { "lead.email": { from: "edit", to: "hidden" }, "deal.value": { from: "hidden", to: "read" } },
      }),
    ).toEqual([
      ["deal.value", { from: "hidden", to: "read" }],
      ["lead.email", { from: "edit", to: "hidden" }],
    ]);
    expect(roleFieldDelta({ field_access: { "lead.email": { from: "read", to: "read" } } })).toBeNull();
    expect(roleFieldDelta({ field_access: { "lead.email": { from: "secret", to: "hidden" } } })).toBeNull();
  });
});
