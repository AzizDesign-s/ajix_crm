import { describe, expect, it } from "vitest";
import { groupPageRows, groupKey } from "@/components/data-table/record-grouping-model";
import {
  applyWorkspaceListView,
  captureWorkspaceListView,
  readWorkspaceListView,
} from "@/components/data-table/workspace-list-view-model";
import { cleanPanelOptions, dashboardWidgetLayout, panelCopyId } from "@/features/dashboard/workspace-widget-layout";
import { summarizeDeals } from "@/features/records/record-summary-model";
import { changedQuickValues, QUICK_FIELDS, quickEditTables } from "@/features/records/quick-edit-model";
import { reportFieldsAllowed, reportUsesLeadSourceFilter } from "@/features/reports/field-visibility";
import { readReportReminders, reminderChange } from "@/features/reports/workspace-report-reminder-model";
import { reportHasDateRange } from "@/features/reports/workspace-report-range-model";
import { WORKSPACE_REPORTS } from "@/features/reports/workspace-saved-report-model";
import { companySchema, contactSchema, dealSchema, leadSchema, productSchema } from "@/lib/validation/schemas";
import ar from "@/messages/ar.json";
import en from "@/messages/en.json";

type Fields = { entity: string; field: string; access: "hidden" | "read" | "edit" }[];
const ctx = (fields: Fields = [], permissions: Record<string, string> = {}) =>
  ({
    role: { is_superuser: false },
    fieldPermissions: fields,
    permissions,
    modules: ["companies", "deals", "leads", "quotations", "team"],
    accessLevel: "write",
  }) as unknown as Parameters<typeof reportFieldsAllowed>[0];
const all = { "companies.read": "all", "team.read": "all", "quotations.read": "all" };

describe("batch nine reports", () => {
  it("names every report in both languages", () => {
    for (const report of WORKSPACE_REPORTS)
      for (const messages of [en, ar]) expect((messages.reports as Record<string, string>)[report]).toBeTruthy();
  });
  it("hides an added report when a field, owner or permission it needs is missing", () => {
    expect(reportFieldsAllowed(ctx([], all), "customer_value")).toBe(true);
    expect(reportFieldsAllowed(ctx([], {}), "customer_value")).toBe(false);
    expect(
      reportFieldsAllowed(ctx([{ entity: "deal", field: "value", access: "hidden" }], all), "revenue_by_month"),
    ).toBe(false);
    const noOwner = ctx([{ entity: "company", field: "owner_id", access: "hidden" }], all);
    expect(reportFieldsAllowed(noOwner, "companies_by_industry")).toBe(true);
    expect(reportFieldsAllowed(noOwner, "companies_by_industry", true)).toBe(false);
    expect(reportUsesLeadSourceFilter("customer_value")).toBe(false);
    expect(reportHasDateRange("employee_workload")).toBe(false);
  });
  it("reads only well-formed reminders and accepts only offered choices", () => {
    const row = {
      id: "50000000-0000-4000-8000-000000000001",
      report: "pipeline",
      days: 30,
      frequency: "weekly",
      next_on: "2026-12-28",
    };
    expect(readReportReminders([row])).toEqual([row]);
    expect(readReportReminders([{ ...row, frequency: "hourly" }])).toBeNull();
    expect(readReportReminders(null)).toBeNull();
    const add = { action: "add", report: "pipeline", days: 30, frequency: "daily" };
    expect(reminderChange.safeParse(add).success).toBe(true);
    expect(reminderChange.safeParse({ ...add, days: 31 }).success).toBe(false);
  });
});

describe("batch nine saved views", () => {
  const rules = JSON.stringify({ m: "all", g: [{ m: "all", r: [["industry", "empty", ""]] }] });
  const unit = "team:50000000-0000-4000-8000-000000000001";
  const columns = { order: ["segment"], hidden: ["industry"], density: "compact" };
  it("round-trips conditions, unit, grouping and columns in one stable form", () => {
    const params = new URLSearchParams({ rules, unit, group: "industry" });
    const view = captureWorkspaceListView("companies", params, "name", "asc", { ...columns, pinnedEnd: "segment" });
    expect(view).toMatchObject({ rules: JSON.parse(rules), unit, group: "industry", columns });
    expect(JSON.stringify(readWorkspaceListView("companies", JSON.stringify(view)))).toBe(JSON.stringify(view));
    const applied = applyWorkspaceListView("companies", new URLSearchParams("q=live"), view);
    expect(applied.get("rules")).toBe(rules);
    expect([applied.get("unit"), applied.get("group"), applied.get("q")]).toEqual([unit, "industry", "live"]);
  });
  it("drops invalid parts and clears conditions the view does not have", () => {
    const params = new URLSearchParams({ rules: "{broken", unit: "team:x", group: "annual_revenue" });
    const view = captureWorkspaceListView("companies", params, "name", "asc", { density: "huge" });
    expect(view).toEqual({ sort: "name", direction: "asc", filters: {} });
    const applied = applyWorkspaceListView("companies", new URLSearchParams({ rules, unit, group: "industry" }), view);
    expect(["rules", "unit", "group"].map((key) => applied.has(key))).toEqual([false, false, false]);
  });
  it("groups one page without losing rows or their order", () => {
    const rows = [
      { id: "1", v: "b" },
      { id: "2", v: null },
      { id: "3", v: "a" },
      { id: "4", v: "b" },
    ];
    const grouped = groupPageRows(rows, (row) => row.v);
    expect(grouped.rows.map(({ id }) => id)).toEqual(["1", "4", "3", "2"]);
    expect(grouped.headings.get("1")).toEqual({ value: "b", count: 2 });
    expect(grouped.headings.get("2")).toEqual({ value: null, count: 1 });
    expect(groupKey("email")).toBeNull();
  });
});

describe("batch nine dashboard panels", () => {
  it("keeps one copy per chart panel and only suitable options", () => {
    const raw = JSON.stringify({
      order: ["pipeline", "pipeline~2", "agenda~2", "won-trend~2"],
      hidden: ["won-trend~2"],
      options: { "pipeline~2": { title: " Stages ", chart: "donut", other: 1 }, agenda: { title: "No" } },
    });
    expect(dashboardWidgetLayout(raw, ["pipeline", "agenda"])).toEqual({
      order: ["pipeline", "pipeline~2", "agenda"],
      hidden: [],
      // Lists have had a title of their own since batch 18, but still no second copy.
      options: { "pipeline~2": { title: "Stages", chart: "donut" }, agenda: { title: "No" } },
    });
    expect(panelCopyId("agenda")).toBeNull();
    expect(cleanPanelOptions("won-trend", { chart: "funnel" })).toBeNull();
  });
});

describe("batch nine record pages", () => {
  it("adds up only workspace-currency deals", () => {
    const deals = [
      { status: "open", value: "10.10", currency: "AED" },
      { status: "open", value: 5, currency: "USD" },
      { status: "won", value: 20.2, currency: "AED" },
      { status: "lost", value: 99, currency: "AED" },
    ];
    expect(summarizeDeals(deals, "AED")).toEqual({ complete: true, open: 2, openValue: 10.1, wonValue: 20.2 });
    expect(summarizeDeals(Array(501).fill(deals[0]), "AED").complete).toBe(false);
  });
  it("sends only changed values and offers only fields the full form validates", () => {
    expect(changedQuickValues({ unit: "pc", sku: "" }, { unit: "box", sku: " ", extra: "x" })).toEqual({ unit: "box" });
    const shapes = {
      leads: leadSchema,
      contacts: contactSchema,
      companies: companySchema,
      deals: dealSchema,
      products: productSchema,
    };
    for (const table of quickEditTables)
      for (const field of Object.keys(QUICK_FIELDS[table])) {
        expect(Object.keys(shapes[table].shape)).toContain(field);
        for (const messages of [en, ar])
          expect((messages.quickEdit.field as Record<string, string>)[field]).toBeTruthy();
      }
  });
});
