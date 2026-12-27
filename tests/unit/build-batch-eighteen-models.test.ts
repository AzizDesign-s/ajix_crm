import { createElement as h, Fragment } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ resolve: vi.fn(), rpc: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("next-intl/server", () => ({
  getTranslations: async () => Object.assign((key: string) => key, { has: () => false }),
}));
vi.mock("@/lib/auth/workspace", () => ({ resolveWorkspace: mocks.resolve }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ rpc: mocks.rpc }) }));

import { GET as dashboardFile } from "@/app/api/reports/dashboard-summary/route";
import { GET as marketingFile } from "@/app/api/reports/marketing/route";
import { dashboardFileRows } from "@/features/dashboard/workspace-dashboard-summary-export";
import { numberCards } from "@/features/dashboard/workspace-number-cards";
import { PanelParts, PanelRows, PanelTitle } from "@/features/dashboard/workspace-panel-parts";
import { cleanPanelOptions, dashboardWidgetLayout } from "@/features/dashboard/workspace-widget-layout";
import {
  availableMarketingDimensions,
  marketingColumns,
  marketingPeriod,
  marketingRate,
} from "@/features/marketing/marketing-report-model";
import {
  canShowGroupedBuilder,
  customReportDefinition,
  parseCustomReportRows,
} from "@/features/reports/workspace-custom-report-builder-model";
import { canSeeEmployeeSignIns } from "@/features/settings/employee-sign-ins-model";
import type { WorkspaceContext } from "@/lib/permissions";

const all = {
  "dashboard.read": "all",
  "reports.read": "all",
  "reports.export": "all",
  "leads.read": "all",
  "deals.read": "all",
  "marketing.read": "all",
  "products.read": "all",
};
const ctx = (permissions: Record<string, string> = all, hidden: [string, string][] = []) =>
  ({
    accessLevel: "write",
    userId: "u",
    organization: { id: "org", name: "Org", currency: "AED", timezone: "Asia/Dubai" },
    role: { is_superuser: false },
    permissions,
    modules: ["dashboard", "reports", "leads", "deals", "marketing", "products", "settings", "team"],
    fieldPermissions: hidden.map(([entity, field]) => ({ entity, field, access: "hidden" })),
  }) as unknown as WorkspaceContext;

const dashboard = {
  leads: { total: 4, new: 2, qualified: 1, converted_in_period: 1 },
  deals: { active: 3, won: 1, lost: 0, won_value: "250.50", pipeline_value: 900, weighted_value: 450 },
  pipeline_by_stage: [{ name: "New", count: 3, value: 900 }],
  leads_by_status: [{ name: "Open", count: 4 }],
  lead_sources: [{ name: "Website", count: 2, converted: 1 }],
  won_trend: [{ month: "2026-12", count: 1, value: 250.5 }],
  recent: [{ label: "Private marker" }],
};
const text = { label: (key: string) => key, window: (key: string) => key };

describe("build batch eighteen", () => {
  beforeEach(() => vi.clearAllMocks());

  it("keeps only suitable settings for number cards and lists", () => {
    expect(cleanPanelOptions("agenda", { title: " Today ", rows: 3, skip: ["a"], chart: "bar" })).toEqual({
      title: "Today",
      rows: 3,
    });
    expect(cleanPanelOptions("lead-metrics", { rows: 3, skip: ["newLeads", "newLeads", "a b", 4] })).toEqual({
      skip: ["newLeads"],
    });
    expect(cleanPanelOptions("agenda", { rows: 4 })).toBeNull();
    expect(cleanPanelOptions("monthly-target", { rows: 3, title: "Goal" })).toEqual({ title: "Goal" });
    expect(cleanPanelOptions("unknown", { title: "x" })).toBeNull();
    const layout = dashboardWidgetLayout(
      JSON.stringify({ order: ["agenda"], hidden: [], options: { agenda: { rows: 5 }, recent: { rows: 5 } } }),
      ["agenda"],
    );
    expect(layout.options).toEqual({ agenda: { rows: 5 } });
  });

  it("applies a title, a row limit and left-out cards to panels already drawn", () => {
    const Card = ({ label }: { label: string }) => h("i", null, label);
    const card = (key: string, label: string) => h(Card, { key, label });
    const group = h(Fragment, null, card("newLeads", "New"), null, card("totalLeads", "Total"), [
      card("approved", "Approved"),
    ]);
    const { node, cards } = numberCards(group);
    expect(cards.map((item) => item.id)).toEqual(["newLeads", "totalLeads", "approved"]);
    expect(renderToStaticMarkup(h(Fragment, null, node))).toBe("<i>New</i><i>Total</i><i>Approved</i>");
    expect(renderToStaticMarkup(h(PanelParts, { value: { skip: ["totalLeads", "approved"] }, children: node }))).toBe(
      "<i>New</i>",
    );
    const list = h(
      Fragment,
      null,
      h(PanelTitle, { children: "Standard" }),
      h(PanelRows, { fallback: 2, children: ["a", "b", "c", "d"].map((x) => h("b", { key: x }, x)) }),
    );
    expect(renderToStaticMarkup(list)).toBe("Standard<b>a</b><b>b</b>");
    expect(renderToStaticMarkup(h(PanelParts, { value: { title: "Mine", rows: 3 }, children: list }))).toBe(
      "Mine<b>a</b><b>b</b><b>c</b>",
    );
  });

  it("exports the dashboard without record names or hidden amounts", () => {
    const rows = dashboardFileRows(ctx(), dashboard, text);
    expect(rows).toContainEqual({
      section: "title",
      label: "wonValue",
      count: null,
      value: 250.5,
      window: "selected_period",
    });
    expect(rows).toContainEqual({
      section: "wonTrend",
      label: "2026-12",
      count: 1,
      value: 250.5,
      window: "last_six_months",
    });
    expect(JSON.stringify(rows)).not.toContain("Private marker");
    const restricted = dashboardFileRows(ctx(all, [["deal", "value"]]), dashboard, text);
    expect(restricted.length).toBeGreaterThan(0);
    expect(restricted.every((row) => row.value === null)).toBe(true);
    const { "reports.export": _export, ...viewer } = all;
    expect(dashboardFileRows(ctx(viewer), dashboard, text)).toEqual([]);
  });

  // The first use loads the Excel and PDF libraries, which is slow on a busy computer.
  it("creates an audited Excel dashboard and refuses unknown formats", async () => {
    mocks.resolve.mockResolvedValue({ ok: true, ctx: ctx() });
    mocks.rpc.mockImplementation(async (name: string) => ({
      data: name === "crm_dashboard" ? dashboard : null,
      error: null,
    }));
    const get = (query: string) =>
      dashboardFile(new Request("https://crm.example.test/api/reports/dashboard-summary?range=30" + query));
    expect((await get("&format=exe")).status).toBe(400);
    const file = await get("&format=xlsx");
    expect(file.status).toBe(200);
    expect(new TextDecoder().decode((await file.arrayBuffer()).slice(0, 2))).toBe("PK");
    expect(mocks.rpc).toHaveBeenCalledWith(
      "log_data_export",
      expect.objectContaining({
        p_filters: expect.objectContaining({ report: "dashboard", format: "xlsx", days: 30 }),
      }),
    );
    mocks.rpc.mockImplementation(async (name: string) =>
      name === "crm_dashboard" ? { data: dashboard, error: null } : { data: null, error: { code: "x" } },
    );
    expect((await get("&format=xlsx")).status).toBe(503);
  }, 30_000);

  it("limits the marketing report to allowed groups and dates", async () => {
    expect(availableMarketingDimensions(ctx())).toHaveLength(5);
    expect(availableMarketingDimensions(ctx(all, [["lead", "campaign_id"]]))).toEqual(["source", "utm", "month"]);
    expect(availableMarketingDimensions(ctx({ "marketing.read": "all" }))).toEqual([]);
    expect(marketingPeriod(undefined, undefined, "2026-12-27")).toEqual({ from: "2026-09-29", to: "2026-12-27" });
    expect(marketingPeriod("2026-02-30", "2026-03-01", "2026-12-27")).toBeNull();
    expect(marketingPeriod("2025-01-01", "2026-12-27", "2026-12-27")).toBeNull();
    expect(marketingPeriod("2026-12-27", "2026-12-26", "2026-12-27")).toBeNull();
    const row = { label: null, leads: 4, qualified: 2, converted: 1, won: null, won_value: null };
    expect(marketingColumns([row])).toEqual(["leads", "qualified", "converted"]);
    expect(marketingRate(1, 4)).toBe(0.25);
    expect(marketingRate(0, 0)).toBeNull();

    const get = (by: string) => marketingFile(new Request("https://crm.example.test/api/reports/marketing?by=" + by));
    mocks.resolve.mockResolvedValue({ ok: true, ctx: ctx(all, [["lead", "campaign_id"]]) });
    expect((await get("campaign")).status).toBe(403);
    expect(mocks.rpc).not.toHaveBeenCalled();
    mocks.rpc.mockImplementation(async (name: string) => ({
      data:
        name === "workspace_marketing_report"
          ? { currency: "AED", groups: 1, other_currency: 0, rows: [{ ...row, label: "=Website" }] }
          : null,
      error: null,
    }));
    const file = await get("source");
    expect(file.status).toBe(200);
    // A name can never run as a spreadsheet formula.
    expect(await file.text()).toContain("'=Website,4,2,1");
  });

  it("offers the new report groups only when their fields are visible", () => {
    expect(canShowGroupedBuilder(ctx(), "leads_owner")).toBe(true);
    expect(canShowGroupedBuilder(ctx(all, [["employee", "full_name"]]), "leads_owner")).toBe(false);
    expect(canShowGroupedBuilder(ctx(all, [["employee", "full_name"]]), "leads_source")).toBe(true);
    expect(canShowGroupedBuilder(ctx({ "reports.read": "all" }), "products_status")).toBe(false);
    const query = { from: "2026-12-01", to: "2026-12-27" };
    expect(customReportDefinition({ ...query, dataset: "deals_owner", metric: ["count", "won"] }).run).not.toBeNull();
    expect(customReportDefinition({ ...query, dataset: "deals_stage", metric: ["won"] }).run).toBeNull();
    const rows = { truncated: false, rows: [{ label: "draft", values: { count: 1 } }] };
    expect(parseCustomReportRows(rows, ["count"], "products_status")).toBeNull();
    expect(parseCustomReportRows(rows, ["count"], "deals_stage")).not.toBeNull();
  });

  it("shows employee sign-ins only with both audit and team access", () => {
    expect(canSeeEmployeeSignIns(ctx({ "audit.read": "all" }))).toBe(false);
    expect(canSeeEmployeeSignIns(ctx({ "audit.read": "all", "team.read": "all" }))).toBe(true);
  });
});
