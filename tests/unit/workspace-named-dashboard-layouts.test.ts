import { beforeEach, expect, it, vi } from "vitest";
import { dashboardBrowserKey } from "@/features/dashboard/workspace-widget-layout";
import { dashboardWidgetIds, permittedDashboardWidgetIds } from "@/features/crm/workspace-dashboard-view";
import { manageNamedDashboardLayout, syncWorkspaceDashboard } from "@/features/dashboard/workspace-widget-sync-action";
import type { WorkspaceContext } from "@/lib/permissions";
import { readFileSync } from "node:fs";

const m = vi.hoisted(() => ({ resolve: vi.fn(), rpc: vi.fn() }));
vi.mock("@/lib/auth/workspace", () => ({ resolveWorkspace: m.resolve }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ rpc: m.rpc }) }));
const ctx = (fields: WorkspaceContext["fieldPermissions"] = []) =>
  ({
    accessLevel: "write",
    organization: { id: "org" },
    userId: "account",
    role: { is_superuser: false },
    modules: ["leads", "deals", "activities", "quotations"],
    permissions: {
      "dashboard.read": "all",
      "leads.read": "own",
      "deals.read": "team",
      "activities.read": "own",
      "quotations.read": "own",
    },
    fieldPermissions: fields,
  }) as unknown as WorkspaceContext;
const scope = dashboardBrowserKey("org", "account");
const id = "50000000-0000-4000-8000-000000000001";
const layout = { order: ["agenda", "pipeline", "lead-sources"], hidden: ["lead-sources"], wide: ["pipeline"] };
beforeEach(() => {
  vi.resetAllMocks();
  m.resolve.mockResolvedValue({ ok: true, ctx: ctx() });
  m.rpc.mockResolvedValue({ data: { status: "ok" }, error: null });
});

it("derives presentation IDs from exact dashboard, module, record-scope and field permissions", () => {
  expect(permittedDashboardWidgetIds(ctx())).toEqual(
    dashboardWidgetIds.filter(
      (id) => !["directory-metrics", "subscription-capacity", "monthly-target", "approvals"].includes(id),
    ),
  );
  const directory = {
    ...ctx(),
    modules: [...ctx().modules, "contacts"],
    permissions: { ...ctx().permissions, "contacts.read": "own" as const },
  } as WorkspaceContext;
  expect(permittedDashboardWidgetIds(directory)).toEqual(
    dashboardWidgetIds.filter((id) => !["subscription-capacity", "monthly-target", "approvals"].includes(id)),
  );
  const administrator = { ...directory, permissions: { ...directory.permissions, "settings.manage": "all" as const } };
  expect(permittedDashboardWidgetIds(administrator)).toEqual(
    dashboardWidgetIds.filter((id) => id !== "monthly-target" && id !== "approvals"),
  );
  const targetReader = {
    ...administrator,
    modules: [...administrator.modules, "reports"],
    permissions: {
      ...administrator.permissions,
      "deals.read": "all" as const,
      "reports.read": "all" as const,
      "quotations.approve": "all" as const,
    },
  };
  expect(permittedDashboardWidgetIds(targetReader)).toEqual(dashboardWidgetIds);
  expect(
    permittedDashboardWidgetIds(
      ctx([
        { entity: "lead", field: "source_id", access: "hidden" },
        { entity: "deal", field: "value", access: "hidden" },
      ]),
    ),
  ).toEqual([
    "lead-metrics",
    "deal-metrics",
    "quote-metrics",
    "activity-metrics",
    "agenda",
    "lead-status",
    "recent",
    "notifications",
    "lead-conversion",
  ]);
  const denied = { ...ctx(), permissions: { "activities.read": "own" as const } };
  expect(permittedDashboardWidgetIds(denied)).toEqual([]);
  const personal = { ...ctx(), permissions: { "dashboard.read": "all" as const, "deals.read": "own" as const } };
  expect(permittedDashboardWidgetIds(personal)).not.toContain("leaderboard");
  const sql = readFileSync(
    new URL("../../supabase/migrations/20260101013220_widgets_and_bulk_actions.sql", import.meta.url),
    "utf8",
  );
  const ids = sql
    .match(/select array\[(.*?)\]::text\[\];/)?.[1]
    ?.match(/'[^']+'/g)
    ?.map((value) => value.slice(1, -1));
  expect(ids).toEqual(dashboardWidgetIds);
});

it("saves named dashboard layout settings only and sends precise source identity for rename or duplication", async () => {
  expect(
    await manageNamedDashboardLayout(scope, { kind: "save", name: " Overview ", view: JSON.stringify(layout) }),
  ).toEqual({ status: "ok" });
  expect(m.rpc).toHaveBeenLastCalledWith("workspace_named_dashboard_layout", {
    p_org: "org",
    p_operation: "save",
    p_id: null,
    p_name: "Overview",
    p_layout: layout,
  });
  for (const kind of ["rename", "duplicate"]) {
    expect(await manageNamedDashboardLayout(scope, { kind, id, expectedName: "Overview", name: "Focus" })).toEqual({
      status: "ok",
    });
    expect(m.rpc).toHaveBeenLastCalledWith("workspace_named_dashboard_layout", {
      p_org: "org",
      p_operation: kind,
      p_id: id,
      p_name: "Focus",
      p_layout: { expectedName: "Overview" },
    });
  }
});

it("rejects foreign scope, data-bearing payloads, hidden widgets and unapproved dashboard access before RPC", async () => {
  const hidden = ctx([{ entity: "deal", field: "value", access: "hidden" }]);
  m.resolve.mockResolvedValue({ ok: true, ctx: hidden });
  const save = { kind: "save", name: "Focus", view: JSON.stringify(layout) };
  expect(await manageNamedDashboardLayout(scope, save)).toEqual({ status: "unavailable" });
  expect(await syncWorkspaceDashboard(scope, "save", layout)).toEqual({ ok: false });
  expect(await manageNamedDashboardLayout(dashboardBrowserKey("other", "account"), { kind: "list" })).toEqual({
    status: "unavailable",
  });
  m.resolve.mockResolvedValue({ ok: true, ctx: ctx() });
  expect(
    await manageNamedDashboardLayout(scope, { ...save, view: JSON.stringify({ ...layout, results: [1] }) }),
  ).toEqual({ status: "unavailable" });
  expect(
    await manageNamedDashboardLayout(scope, {
      kind: "duplicate",
      id,
      expectedName: "Overview",
      name: "Focus",
      view: JSON.stringify(layout),
    }),
  ).toEqual({ status: "unavailable" });
  m.resolve.mockResolvedValue({ ok: true, ctx: { ...ctx(), permissions: {} } });
  expect(await manageNamedDashboardLayout(scope, { kind: "list" })).toEqual({ status: "unavailable" });
  expect(await syncWorkspaceDashboard(scope, "read")).toEqual({ ok: false });
  expect(m.rpc).not.toHaveBeenCalled();
});

it("accepts metadata-only list rows and rejects unpermitted load results and surfaces conflict", async () => {
  const item = { id, name: "Overview", available: true };
  m.rpc.mockResolvedValueOnce({ data: { status: "ok", rows: [item] }, error: null });
  expect(await manageNamedDashboardLayout(scope, { kind: "list" })).toEqual({ status: "ok", rows: [item] });
  m.rpc.mockResolvedValueOnce({ data: { status: "ok", rows: [{ ...item, view: layout }] }, error: null });
  expect(await manageNamedDashboardLayout(scope, { kind: "list" })).toEqual({ status: "unavailable" });
  m.resolve.mockResolvedValue({ ok: true, ctx: ctx([{ entity: "deal", field: "value", access: "hidden" }]) });
  m.rpc.mockResolvedValueOnce({ data: { status: "ok", view: layout }, error: null });
  expect(await manageNamedDashboardLayout(scope, { kind: "load", id })).toEqual({ status: "unavailable" });
  m.rpc.mockResolvedValueOnce({ data: { status: "conflict" }, error: null });
  expect(
    await manageNamedDashboardLayout(scope, { kind: "rename", id, expectedName: "Original", name: "New" }),
  ).toEqual({ status: "conflict" });
});
