import { beforeEach, describe, expect, it, vi } from "vitest";

const org = "7b160000-0000-4000-8000-0000000000a1";
const user = "7b160000-0000-4000-8000-0000000000b1";
const mocks = vi.hoisted(() => ({ getWorkspace: vi.fn(), resolveWorkspace: vi.fn(), rpc: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("next-intl/server", () => ({ getTranslations: async () => (key: string) => key }));
vi.mock("@/lib/auth/workspace", () => ({
  getWorkspace: mocks.getWorkspace,
  resolveWorkspace: mocks.resolveWorkspace,
}));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ rpc: mocks.rpc }) }));

import { recordColumnScope } from "@/components/data-table/record-column-visibility-model";
import { recordWidthStorageKey } from "@/components/data-table/record-column-widths-model";
import { favoriteKey } from "@/components/layouts/workspace-favorites-model";
import { navigationOrderKey } from "@/components/layouts/workspace-navigation-order";
import { saveDisplayCopy } from "@/features/profile/display-copy-action";
import { saveTeamSalesTarget } from "@/features/reports/team-sales-target-action";
import { auditChanges } from "@/features/settings/workspace-audit-changes";
import { notificationDestination, workspaceNotificationCategory } from "@/features/shell/workspace-notification-model";
import { collectDisplayChoices, isCopiedChoice, restorableChoices } from "@/lib/display-copy";
import type { WorkspaceContext } from "@/lib/permissions";

const ctx = (permissions: Record<string, string>) =>
  ({
    organization: { id: org },
    userId: user,
    permissions,
    role: { is_superuser: false },
    modules: ["leads", "deals", "team", "settings", "activities"],
    accessLevel: "write",
    fieldPermissions: [],
  }) as unknown as WorkspaceContext;

beforeEach(() => {
  vi.clearAllMocks();
  mocks.getWorkspace.mockResolvedValue(ctx({}));
  mocks.rpc.mockResolvedValue({ data: "saved", error: null });
});

describe("account copy of display choices", () => {
  const favorites = favoriteKey(user, org);
  const columns = recordColumnScope("leads", org, user);
  it("takes this person's choices and nothing else from a shared browser", () => {
    const entries: Record<string, string> = {
      theme: "dark",
      "ajix-ui": "{}",
      [favorites]: "[]",
      [navigationOrderKey(favorites)]: "[]",
      [columns]: "{}",
      [recordWidthStorageKey(columns)]: "{}",
      [favoriteKey("someone-else", org)]: "[]",
      [favoriteKey(user, "another-workspace")]: "[]",
      "sb-auth-token": "secret",
      "ajix-draft:lead": "text",
    };
    const keys = Object.keys(entries);
    const storage = { length: keys.length, key: (i: number) => keys[i]!, getItem: (k: string) => entries[k]! };
    const copy = collectDisplayChoices(storage, "iso.h24.dot", org, user);
    expect(Object.keys(copy)).toEqual([...keys.slice(0, 6), "ajix-formats"]);
    expect(restorableChoices({ ...copy, "sb-auth-token": "x" }, org, user).map(([key]) => key)).toEqual(
      keys.slice(0, 6),
    );
    expect(isCopiedChoice("ajix-formats", org, user)).toBe(false);
  });
  it("refuses unknown keys and another workspace before reaching the database", async () => {
    expect((await saveDisplayCopy({ org, choices: { theme: "dark", "ajix-formats": "iso.h24.dot" } })).ok).toBe(true);
    expect((await saveDisplayCopy({ org, choices: {} })).ok).toBe(true);
    expect(mocks.rpc).toHaveBeenCalledTimes(2);
    for (const input of [
      { org, choices: { "sb-auth-token": "x" } },
      { org: user, choices: { theme: "dark" } },
      { org, choices: { theme: "x".repeat(8001) } },
    ])
      expect((await saveDisplayCopy(input)).ok).toBe(false);
    expect(mocks.rpc).toHaveBeenCalledTimes(2);
  });
});

describe("branch target action", () => {
  const input = { team: org, kind: "branch", month: "2026-12-01", currency: "AED", amount: "100.50" };
  it("saves through the branch function and needs both permissions", async () => {
    mocks.resolveWorkspace.mockResolvedValue({
      ok: true,
      ctx: ctx({ "settings.manage": "all", "team.manage": "all" }),
    });
    expect((await saveTeamSalesTarget(input)).ok).toBe(true);
    expect(mocks.rpc).toHaveBeenCalledWith("set_workspace_branch_sales_target", {
      p_org: org,
      p_branch: org,
      p_month: "2026-12-01",
      p_currency: "AED",
      p_target: "100.50",
    });
    mocks.resolveWorkspace.mockResolvedValue({ ok: true, ctx: ctx({ "settings.manage": "all" }) });
    expect((await saveTeamSalesTarget(input)).ok).toBe(false);
    expect(mocks.rpc).toHaveBeenCalledTimes(1);
  });
});

describe("new notices and audit details", () => {
  it("files each notice under one category and opens lists only with access", () => {
    expect(
      ["assignment.leads", "meeting.invited", "deal.won", "invitation.accepted", "usage.storage_80"].map(
        workspaceNotificationCategory,
      ),
    ).toEqual(["assignments", "meetings", "deals", "invitations", "usage"]);
    expect(notificationDestination("/app/deals", ctx({ "deals.read": "own" }))).toEqual({ href: "/app/deals" });
    expect(notificationDestination("/app/deals", ctx({ "leads.read": "own" }))).toBeNull();
  });
  it("names the changed field but not redacted text", () => {
    const changes = { body: { from: "[redacted]", to: "[redacted]" }, is_active: { from: true, to: false } };
    expect(auditChanges(ctx({}), { entity_type: "email_templates", changes }, new Map())).toEqual([
      { field: "body", from: null, to: null, hidden: true },
      { field: "is_active", from: "true", to: "false", hidden: false },
    ]);
  });
});
