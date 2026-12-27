import { describe, expect, it } from "vitest";
import { reminderTimeAllowed } from "@/features/activities/task-reminder-model";
import { authenticatorNameInput, authenticators } from "@/features/auth/authenticator-model";
import { roleConflicts } from "@/features/roles/role-conflicts-model";
import { draftWorkspaceRole } from "@/features/roles/workspace-role-draft";
import { policyState, securityPolicyInput } from "@/features/settings/security-policy-model";
import { notificationDestination } from "@/features/shell/workspace-notification-model";
import { twoFactorResetInput } from "@/features/team/two-factor-reset-model";
import type { WorkspaceContext } from "@/lib/permissions";
import ar from "@/messages/ar.json";
import en from "@/messages/en.json";

const id = "3f0c2a52-6a53-4d6e-9d1c-2f7f0a3b1c11";

describe("two-factor", () => {
  it("lists verified authenticators oldest first and hides generated names", () => {
    const row = (name: string, day: number, status = "verified") => ({
      id: name,
      friendly_name: name,
      created_at: `2026-12-0${day}T00:00:00Z`,
      status,
    });
    expect(
      authenticators([row("Work phone", 2), row(`AJIX CRM ${id}`, 1), row("Half done", 3, "unverified")]).map(
        ({ name }) => name,
      ),
    ).toEqual([null, "Work phone"]);
    expect(authenticators(null)).toEqual([]);
    expect(authenticatorNameInput.safeParse(" a ").success).toBe(false);
  });
  it("accepts only complete policies and known identity checks", () => {
    const ok = (value: unknown) => securityPolicyInput.safeParse(value).success;
    expect(ok({ twoFactor: "everyone", days: 7 })).toBe(true);
    expect(ok({ twoFactor: "optional", days: null })).toBe(true);
    expect(ok({ twoFactor: "optional", days: 7 })).toBe(false);
    expect(ok({ twoFactor: "everyone", days: null })).toBe(false);
    expect(ok({ twoFactor: "everyone", days: 3 })).toBe(false);
    const now = new Date("2026-12-26T10:00:00Z");
    expect(policyState({ two_factor: "everyone", enforced_from: "2026-12-26T10:00:00Z" }, now)).toBe("active");
    expect(policyState({ two_factor: "everyone", enforced_from: "2026-12-27T10:00:00Z" }, now)).toBe("scheduled");
    expect(policyState({ two_factor: "optional", enforced_from: null }, now)).toBe("optional");
    expect(twoFactorResetInput.safeParse({ member: id, identity: "email" }).success).toBe(false);
  });
  it("opens a help request only for people who manage the team", () => {
    const ctx = (permissions: Record<string, string>) =>
      ({
        role: { is_superuser: false },
        permissions,
        modules: ["team"],
        accessLevel: "write",
      }) as unknown as WorkspaceContext;
    expect(notificationDestination(`/app/team/${id}`, ctx({ "team.manage": "all" }))).toEqual({
      href: `/app/team/${id}`,
    });
    expect(notificationDestination(`/app/team/${id}`, ctx({}))).toBeNull();
    expect(notificationDestination("/app/team/new", ctx({ "team.manage": "all" }))).toBeNull();
  });
});

describe("role conflicts", () => {
  const definitions = ["leads.read", "leads.update", "deals.read", "team.read", "products.cost_read"]
    .concat("products.cost_update", "roles.manage")
    .map((key) => ({ key }));
  const owner = { superuser: true, scopes: {}, rules: [] };
  const kinds = (input: Partial<Parameters<typeof roleConflicts>[0]>) =>
    roleConflicts({ definitions, grants: {}, rules: [], viewer: owner, ...input }).map(
      ({ kind, subject }) => `${kind}:${subject}`,
    );
  it("explains permissions that depend on another one", () => {
    expect(kinds({ grants: { "leads.update": "team" } })).toEqual(["needsRead:leads.update"]);
    expect(kinds({ grants: { "leads.update": "all", "leads.read": "own" } })).toEqual(["widerThanRead:leads.update"]);
    expect(kinds({ grants: { "leads.update": "own", "leads.read": "all" } })).toEqual([]);
    expect(kinds({ grants: { "products.cost_update": "all" } })).toEqual(["needsRead:products.cost_update"]);
    expect(kinds({ grants: { "roles.manage": "all", "marketing.read": "all" } })).toEqual([
      "unavailable:marketing.read",
    ]);
  });
  it("offers a fix that removes the conflict, and none the person may not grant", () => {
    const [found] = roleConflicts({ definitions, grants: { "leads.update": "team" }, rules: [], viewer: owner });
    expect(found?.fix).toEqual({ type: "grant", key: "leads.read", scope: "team" });
    expect(kinds({ grants: { "leads.update": "team", "leads.read": "team" } })).toEqual([]);
    const limited = { superuser: false, scopes: { "leads.update": "team" } as const, rules: [] };
    expect(
      roleConflicts({ definitions, grants: { "leads.update": "team" }, rules: [], viewer: limited })[0]?.fix,
    ).toBeUndefined();
  });
  it("puts what the database refuses first", () => {
    const hidden = { entity: "lead", field: "email", access: "hidden" } as const;
    const viewer = { superuser: false, scopes: { "leads.read": "own" } as const, rules: [hidden] };
    const input = { grants: { "leads.read": "all" } as const, rules: [], viewer };
    expect(kinds(input)).toEqual(["beyondYours:leads.read", "fieldBeyondYours:lead.email"]);
    expect(kinds({ rules: [hidden] })).toEqual(["fieldWithoutRecord:lead.email"]);
    expect(roleConflicts({ definitions, ...input }).every(({ blocking }) => blocking)).toBe(true);
    for (const messages of [en, ar])
      for (const kind of ["needsRead", "widerThanRead", "unavailable", "beyondYours", "fieldBeyondYours"] as const)
        expect(messages.roleConflicts.kinds[kind]).toBeTruthy();
  });
  it("can copy a role that limits employee details or meeting participants", () => {
    const source = {
      id,
      name: "HR",
      description: null,
      rank: 10,
      is_superuser: false,
      role_permissions: [],
      field_permissions: [
        { entity: "employee", field: "work_phone", access: "hidden" as const },
        { entity: "activity", field: "participants", access: "read" as const },
      ],
    };
    const viewer = { role: { is_superuser: true, rank: 100 }, permissions: {}, fieldPermissions: [] };
    expect(draftWorkspaceRole(source, viewer as never, [])?.fieldRules).toHaveLength(2);
    const unknown = {
      ...source,
      field_permissions: [{ entity: "employee", field: "salary", access: "hidden" as const }],
    };
    expect(draftWorkspaceRole(unknown, viewer as never, [])).toBeNull();
  });
});

it("allows reminders only in the coming year", () => {
  const now = Date.parse("2026-12-26T10:00:00Z");
  expect(reminderTimeAllowed("2026-12-26T10:05:00Z", now)).toBe(true);
  for (const bad of [null, "2026-12-26T09:00:00Z", "2028-01-01T00:00:00Z", "x"])
    expect(reminderTimeAllowed(bad, now)).toBe(false);
});
