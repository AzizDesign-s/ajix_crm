import { readFileSync } from "node:fs";
import { NextIntlClientProvider } from "next-intl";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ resolveWorkspace: vi.fn(), rpc: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/i18n/navigation", () => ({ Link: "a" }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh() {} }) }));
vi.mock("next-intl/server", () => ({ getTranslations: async () => (key: string) => key }));
vi.mock("@/lib/auth/workspace", () => ({ resolveWorkspace: mocks.resolveWorkspace }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ rpc: mocks.rpc }) }));

import { dashboardWidgetIds, permittedPanelIds } from "@/features/crm/workspace-dashboard-view";
import { WorkspaceChartPanel } from "@/features/dashboard/workspace-chart-panel";
import { dashboardWidgetHref } from "@/features/dashboard/workspace-dashboard-widget-links";
import { exportDashboardPanel, loadDashboardPanel } from "@/features/dashboard/workspace-panel-action";
import { WorkspacePanelLibrary } from "@/features/dashboard/workspace-panel-library";
import { panelChange, panelNeedsOwnData, panelTotal } from "@/features/dashboard/workspace-panel-model";
import { WorkspacePanelTools } from "@/features/dashboard/workspace-panel-tools";
import {
  cleanPanelOptions,
  dashboardWidgetLayout,
  optionalPanelIds,
  panelCopyId,
} from "@/features/dashboard/workspace-widget-layout";
import { QuotationPreview } from "@/features/quotations/quotation-preview";
import type { WorkspaceContext } from "@/lib/permissions";

const messages = Object.fromEntries(
  ["en", "ar"].map((locale) => [locale, JSON.parse(readFileSync(`src/messages/${locale}.json`, "utf8"))]),
);
const draw = (node: React.ReactNode, locale = "en") =>
  renderToStaticMarkup(
    createElement(
      NextIntlClientProvider,
      {
        locale,
        messages: messages[locale],
        timeZone: "UTC",
        onError: (error: Error) => {
          throw error;
        },
      } as unknown as React.ComponentProps<typeof NextIntlClientProvider>,
      node,
    ),
  );
const ctx = (change: object = {}) =>
  ({
    accessLevel: "write",
    userId: "u1",
    organization: { id: "o1", currency: "AED" },
    role: { is_superuser: false },
    modules: ["leads", "deals", "marketing", "team", "reports"],
    permissions: {
      "dashboard.read": "all",
      "leads.read": "all",
      "deals.read": "all",
      "marketing.read": "all",
      "team.read": "all",
      "reports.read": "all",
      "reports.export": "all",
    },
    fieldPermissions: [],
    ...change,
  }) as unknown as WorkspaceContext;
const optional = (value: WorkspaceContext) =>
  permittedPanelIds(value).filter((id) => optionalPanelIds.some((panel) => panel === id));

describe("optional performance panels", () => {
  it("leaves existing dashboards alone until a panel is added", () => {
    const permitted = ["pipeline", "agenda", ...optionalPanelIds];
    expect(dashboardWidgetLayout("", permitted)).toEqual({ order: ["pipeline", "agenda"], hidden: [] });
    const saved = JSON.stringify({ order: ["agenda"], hidden: [] });
    expect(dashboardWidgetLayout(saved, permitted).order).toEqual(["agenda", "pipeline"]);
    const added = JSON.stringify({ order: ["team-performance", "team-performance~2"], hidden: [] });
    expect(dashboardWidgetLayout(added, permitted).order).toEqual([
      "team-performance",
      "team-performance~2",
      "pipeline",
      "agenda",
    ]);
    expect(dashboardWidgetLayout(added, ["pipeline"]).order).toEqual(["pipeline"]);
  });
  it("offers each panel only with the access it needs", () => {
    expect(optional(ctx())).toEqual([...optionalPanelIds]);
    const allowed = ctx().permissions;
    const without = (key: string) =>
      optional(ctx({ permissions: Object.fromEntries(Object.entries(allowed).filter(([name]) => name !== key)) }));
    expect(optional(ctx({ permissions: { ...allowed, "deals.read": "own" } }))).toEqual(["campaign-performance"]);
    expect(without("team.read")).not.toContain("branch-performance");
    expect(without("marketing.read")).not.toContain("campaign-performance");
    const hidden = (entity: string, field: string) =>
      optional(ctx({ fieldPermissions: [{ entity, field, access: "hidden" }] }));
    expect(hidden("lead", "campaign_id")).not.toContain("campaign-performance");
    expect(hidden("deal", "value")).toEqual(["campaign-performance"]);
    expect(permittedPanelIds(ctx({ permissions: {} }))).toEqual([]);
  });
  it("names the same panels as the database", () => {
    const sql = readFileSync("supabase/migrations/20260101013340_performance_panels.sql", "utf8");
    const ids = sql
      .match(/select array\[(.*?)\]::text\[\];/)![1]!
      .match(/'[^']+'/g)!
      .map((id) => id.slice(1, -1));
    expect(ids).toEqual([...dashboardWidgetIds, ...optionalPanelIds]);
    for (const locale of ["en", "ar"])
      for (const id of ids) expect(messages[locale].panelLibrary.about[id], id).toBeTruthy();
    expect(optionalPanelIds.every((id) => panelCopyId(id) === id + "~2")).toBe(true);
  });
  it("always loads its own numbers and accepts a comparison only with a period", () => {
    expect(panelNeedsOwnData("team-performance", undefined)).toBe(true);
    expect(panelNeedsOwnData("lead-sources", { compare: true })).toBe(true);
    expect(cleanPanelOptions("team-performance", { compare: true, metric: "count" })).toEqual({
      compare: true,
      metric: "count",
    });
    expect(cleanPanelOptions("pipeline", { compare: true })).toBeNull();
    expect(cleanPanelOptions("lead-sources", { compare: "yes" })).toBeNull();
  });
  it("compares totals without inventing a percentage", () => {
    expect(
      panelTotal("team-performance", [
        { name: "A", value: 2 },
        { name: "B", value: 3 },
      ]),
    ).toBe(5);
    expect(panelChange(15, 10)).toBe(50);
    expect(panelChange(5, 10)).toBe(-50);
    expect(panelChange(5, 0)).toBeNull();
  });
  it("links to a report only when it is allowed", () => {
    const access = { leads: true, deals: true, activities: true, reports: true };
    expect(dashboardWidgetHref("departments", access, 90, () => true)).toContain("department_performance");
    expect(dashboardWidgetHref("branches", access, 90, () => false)).toBeNull();
    expect(dashboardWidgetHref("campaigns", { ...access, leads: false }, 90, () => true)).toBeNull();
    expect(dashboardWidgetHref("departments", { ...access, deals: false }, 90, () => true)).toBeNull();
  });
});

describe("panel library, tools and preview", () => {
  it("draws in both languages with a named button for each panel", () => {
    const panels = [
      { id: "pipeline", label: "Pipeline", shown: true },
      { id: "team-performance", label: "Won by team", shown: false },
    ];
    expect(draw(createElement(WorkspacePanelLibrary, { panels, onToggle: () => {} }))).toMatch(
      /Remove Pipeline from the dashboard[\s\S]*Add Won by team to the dashboard/,
    );
    for (const locale of ["en", "ar"])
      draw(createElement(WorkspacePanelLibrary, { panels, onToggle: () => {} }), locale);
    const tools = { id: "pipeline", title: "Pipeline", days: 90, onRefresh: () => {} };
    expect(draw(createElement(WorkspacePanelTools, { ...tools, canExport: true }))).toContain(
      "Download Pipeline as CSV",
    );
    expect(draw(createElement(WorkspacePanelTools, { ...tools, canExport: false }))).not.toContain("Download");
    expect(draw(createElement(QuotationPreview, { id: "q", number: "Q-7", fields: [] }))).toContain("Q-7");
  });
  it("shows how many leads converted in table form", () => {
    const html = draw(
      createElement(WorkspaceChartPanel, {
        title: "Leads",
        chart: "table",
        data: {
          rows: [{ name: "Expo", value: 4 }],
          valueLabel: "Leads",
          stack: { series: [], rows: [{ name: "Expo", converted: 1, open: 3 }] },
        },
      }),
    );
    expect(html).toContain("25%");
  });
});

describe("loading and exporting one panel", () => {
  const rows = [{ name: "=Sum", count: 2, value: 50, converted: 0 }];
  const ask = { panel: "team-performance", days: 30 };
  beforeEach(() => {
    mocks.rpc.mockReset().mockResolvedValue({ data: { rows }, error: null });
    mocks.resolveWorkspace.mockReset().mockResolvedValue({ ok: true, ctx: ctx() });
  });
  it("reads the period before without overlap", async () => {
    expect(await loadDashboardPanel({ ...ask, compare: true })).toMatchObject({ ok: true, rows, previous: rows });
    const [now, before] = mocks.rpc.mock.calls;
    expect(now![0]).toBe("workspace_dashboard_performance_panel");
    expect(Date.parse(before![1].p_to)).toBe(Date.parse(now![1].p_from) - 1);
    mocks.rpc.mockClear();
    expect(await loadDashboardPanel({ panel: "pipeline", days: 30, compare: true })).toMatchObject({ previous: null });
    expect(mocks.rpc).toHaveBeenCalledTimes(1);
    expect(mocks.rpc.mock.calls[0]![0]).toBe("workspace_dashboard_panel");
  });
  it("refuses unknown panels and panels this person may not see", async () => {
    for (const bad of [
      { ...ask, panel: "agenda" },
      { ...ask, panel: "constructor" },
      { ...ask, days: 31 },
    ])
      expect(await loadDashboardPanel(bad)).toEqual({ ok: false });
    mocks.resolveWorkspace.mockResolvedValue({ ok: true, ctx: ctx({ modules: ["leads"] }) });
    expect(await loadDashboardPanel(ask)).toEqual({ ok: false });
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
  it("exports only with permission and only when recorded", async () => {
    const file = await exportDashboardPanel({ ...ask, locale: "en" });
    expect(file).toMatchObject({ ok: true, csv: expect.stringContaining("'=Sum,2,50") });
    expect(mocks.rpc).toHaveBeenLastCalledWith(
      "log_data_export",
      expect.objectContaining({ p_entity: "report", p_rows: 1 }),
    );
    mocks.rpc.mockResolvedValueOnce({ data: { rows }, error: null }).mockResolvedValueOnce({ error: { code: "x" } });
    expect(await exportDashboardPanel({ ...ask, locale: "en" })).toEqual({ ok: false });
    mocks.rpc.mockResolvedValueOnce({ data: { rows: [] }, error: null });
    expect(await exportDashboardPanel({ ...ask, locale: "en" })).toEqual({ ok: true, csv: null });
    mocks.rpc.mockClear();
    const permissions = Object.fromEntries(
      Object.entries(ctx().permissions).filter(([name]) => name !== "reports.export"),
    );
    mocks.resolveWorkspace.mockResolvedValue({ ok: true, ctx: ctx({ permissions }) });
    expect(await exportDashboardPanel({ ...ask, locale: "en" })).toEqual({ ok: false });
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
});
