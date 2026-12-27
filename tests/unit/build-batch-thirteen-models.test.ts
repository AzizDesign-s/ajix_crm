import { readFileSync } from "node:fs";
import { NextIntlClientProvider } from "next-intl";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { FormSection } from "@/components/forms/record-form";
import { RecordLayoutEditor } from "@/features/customization/record-layout-editor";
import { editableLayout } from "@/features/customization/record-layout-editor-model";
import {
  applyRecordLayout,
  arrangeDetails,
  emptyLayout,
  fieldState,
  layoutFields,
  layoutProblem,
  quickEditNeedsForm,
  recordLayoutErrors,
  recordLayoutSchema,
  ruleMatches,
  type RecordLayout,
} from "@/features/customization/record-layout-model";
import { WorkspaceConfiguredPanel } from "@/features/dashboard/workspace-configured-panel";
import { panelData, panelNeedsOwnData, panelProgress, panelRows } from "@/features/dashboard/workspace-panel-model";
import { cleanPanelOptions, dashboardWidgetLayout } from "@/features/dashboard/workspace-widget-layout";
import { dashboardMetricIds, visibleMetricDefinitions } from "@/features/reports/metric-definitions";
import { WORKSPACE_REPORTS } from "@/features/reports/workspace-saved-report-model";
import type { WorkspaceContext } from "@/lib/permissions";

vi.mock("@/i18n/navigation", () => ({ Link: "a", useRouter: () => ({}), usePathname: () => "/app" }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh() {} }) }));
vi.mock("@/features/dashboard/workspace-panel-action", () => ({ loadDashboardPanel: vi.fn() }));
vi.mock("@/features/customization/record-layout-action", () => ({
  saveRecordLayout: vi.fn(),
  clearRecordLayout: vi.fn(),
}));

const messages = Object.fromEntries(
  ["en", "ar"].map((locale) => [locale, JSON.parse(readFileSync(`src/messages/${locale}.json`, "utf8"))]),
);
const team = "team:11111111-1111-4111-8111-111111111111";
/** Renders with the real messages and fails on any missing one. */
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

describe("separate settings for each panel", () => {
  it("keeps valid settings and only those the panel supports", () => {
    expect(
      cleanPanelOptions("pipeline", { metric: "count", days: 30, who: team, target: 10, warn: 50, extra: 1 }),
    ).toEqual({ metric: "count", who: team, target: 10, warn: 50 });
    expect(cleanPanelOptions("lead-sources~2", { metric: "count", days: 30 })).toEqual({ days: 30 });
    expect(cleanPanelOptions("lead-sources", { days: 31, who: "team:x", target: -1, warn: 40 })).toBeNull();
    expect(cleanPanelOptions("agenda", { who: team })).toBeNull();
    const raw = JSON.stringify({ order: ["pipeline"], hidden: [], options: { pipeline: { who: team } } });
    expect(dashboardWidgetLayout(raw, ["pipeline"]).options).toEqual({ pipeline: { who: team } });
  });
  it("asks for its own numbers only when it differs from the page", () => {
    expect(panelNeedsOwnData("pipeline", { title: "x", target: 5, metric: "value" })).toBe(false);
    expect(panelNeedsOwnData("pipeline", { metric: "count" })).toBe(true);
    expect(panelNeedsOwnData("lead-status~2", { who: team })).toBe(true);
    expect(panelNeedsOwnData("lead-status", undefined)).toBe(false);
  });
  it("reads database rows strictly", () => {
    expect(panelRows({ rows: [{ name: "New", count: 2, value: "10.50" }] })).toEqual([
      { name: "New", count: 2, value: 10.5, converted: 0 },
    ]);
    expect(panelRows({ rows: [{ name: "", count: 2 }] })).toBeNull();
    expect(panelRows({ rows: [{ name: "New", count: -1 }] })).toBeNull();
    expect(panelRows({ rows: [{ name: "New", count: "many" }] })).toBeNull();
    expect(panelRows(null)).toBeNull();
  });
  it("draws counts without a currency and splits converted leads", () => {
    const money = { rows: [], valueLabel: "Value", currency: "AED" };
    const rows = [{ name: "A", count: 3, value: 90, converted: 1 }];
    expect(panelData("pipeline", money, { metric: "count" }, rows, { deals: "Deals" })).toMatchObject({
      rows: [{ name: "A", value: 3 }],
      valueLabel: "Deals",
      currency: undefined,
    });
    expect(panelData("won-trend", money, { who: team }, rows, { deals: "Deals" })).toMatchObject({
      rows: [{ name: "A", value: 90 }],
      currency: "AED",
    });
    const base = {
      rows: [
        { name: "Converted", value: 9 },
        { name: "Open", value: 9 },
      ],
      valueLabel: "Leads",
      stack: { series: [], rows: [{ name: "Leads" }] },
    };
    const shown = panelData("lead-conversion", base, {}, rows, { deals: "Deals" });
    expect(shown.rows).toEqual([
      { name: "Converted", value: 1 },
      { name: "Open", value: 2 },
    ]);
    expect(shown.stack?.rows).toEqual([{ name: "Leads", converted: 1, open: 2 }]);
  });
  it("measures the target on the right rows", () => {
    const now = new Date("2026-12-26T10:00:00Z");
    const months = [
      { name: "2026-11", value: 900 },
      { name: "2026-12", value: 40 },
    ];
    expect(panelProgress("won-trend", months, { target: 100, warn: 50 }, now)).toMatchObject({
      actual: 40,
      percent: 40,
      state: "low",
    });
    expect(panelProgress("pipeline", months, { target: 900 }, now)?.state).toBe("met");
    expect(panelProgress("lead-conversion", months, { target: 1000 }, now)).toMatchObject({ actual: 900, percent: 90 });
    expect(panelProgress("won-trend", months.slice(0, 1), { target: 100 }, now)?.actual).toBe(0);
    expect(panelProgress("pipeline", months, {}, now)).toBeNull();
  });
  it("never shows the page's wider numbers while a filtered panel is loading", () => {
    const base = { rows: [{ name: "Secret stage", value: 5 }], valueLabel: "Value" };
    const panel = (options: object, locale?: string) =>
      draw(
        createElement(WorkspaceConfiguredPanel, {
          id: "pipeline",
          title: "Mine",
          options,
          base,
          days: 90,
          people: [],
          version: "1",
          canExport: false,
        }),
        locale,
      );
    expect(panel({ who: team })).toContain("Loading this panel");
    expect(panel({ who: team })).not.toContain("Secret stage");
    expect(panel({ target: 10, warn: 80, chart: "table" })).toContain("5 of 10 (50%)");
    expect(panel({ target: 10, warn: 80, chart: "table" })).toContain("Below your warning level");
    expect(panel({ target: 10, chart: "table" }, "ar")).toContain("قيد التقدم");
  });
});

describe("metric definitions", () => {
  const ctx = (permissions: Record<string, string>, fieldPermissions: object[] = []) =>
    ({
      accessLevel: "write",
      role: { is_superuser: false },
      permissions,
      fieldPermissions,
      modules: ["dashboard", "leads", "deals", "quotations", "activities", "reports", "contacts", "companies"],
    }) as unknown as WorkspaceContext;
  it("explains every dashboard number and every report in both languages", () => {
    for (const locale of ["en", "ar"]) {
      const { dashboard, reports } = messages[locale].metricDefinitions;
      expect(Object.keys(dashboard).sort()).toEqual([...dashboardMetricIds].sort());
      expect(Object.keys(reports).sort()).toEqual([...WORKSPACE_REPORTS].sort());
    }
  });
  it("names each number exactly as the screen does", () => {
    const all = visibleMetricDefinitions({
      ...ctx({}),
      role: { is_superuser: true },
    } as unknown as WorkspaceContext).flatMap(({ items }) => items);
    expect(all.length).toBeGreaterThan(20);
    for (const { label } of all)
      expect(typeof label.split(".").reduce((node, key) => node?.[key], messages.en)).toBe("string");
  });
  it("lists only what this person can open", () => {
    const ids = (value: WorkspaceContext) =>
      visibleMetricDefinitions(value).flatMap(({ items }) => items.map(({ id }) => id));
    const seller = ids(ctx({ "dashboard.read": "own", "leads.read": "own" }));
    expect(seller).toContain("newLeads");
    expect(seller).not.toContain("pipelineValue");
    expect(seller.some((id) => id.startsWith("report-"))).toBe(false);
    const noValue = ids(
      ctx({ "dashboard.read": "all", "deals.read": "all" }, [{ entity: "deal", field: "value", access: "hidden" }]),
    );
    expect(noValue).toContain("activeDeals");
    expect(noValue).not.toContain("pipelineValue");
    expect(ids(ctx({}))).toEqual([]);
  });
});

const sections: FormSection[] = [
  {
    title: "Details",
    fields: [
      { name: "name", label: "Name", required: true },
      { name: "industry", label: "Industry" },
      { name: "size", label: "Size", type: "select", options: [{ value: "big", label: "Big" }] },
      { name: "revenue", label: "Revenue", type: "currency" },
      { name: "vip", label: "VIP", type: "checkbox" },
      { name: "locked", label: "Locked", readOnly: true },
    ],
  },
  { title: "Custom", fields: [{ name: "custom_fields.code", label: "Code" }] },
];
const layout = (part: Partial<RecordLayout>): RecordLayout => ({ ...emptyLayout, ...part });
const text = {
  required: "required",
  min: (n: number) => "min" + n,
  max: (n: number) => "max" + n,
  short: (n: number) => "short" + n,
  long: (n: number) => "long" + n,
};
const find = (list: FormSection[], name: string) =>
  list.flatMap((section) => section.fields).find((field) => field.name === name)!;

describe("record layouts", () => {
  it("rearranges the form and never loses a field", () => {
    const out = applyRecordLayout(
      sections,
      layout({ sections: [{ title: "Key facts", titleAr: "أهم المعلومات", fields: ["revenue", "gone", "name"] }] }),
      "ar",
    );
    expect(out[0]).toMatchObject({ title: "أهم المعلومات" });
    expect(out[0]!.fields.map((field) => field.name)).toEqual(["revenue", "name"]);
    expect(
      out
        .flatMap((section) => section.fields)
        .map((field) => field.name)
        .sort(),
    ).toEqual(
      sections
        .flatMap((section) => section.fields)
        .map((field) => field.name)
        .sort(),
    );
    expect(applyRecordLayout(sections, null, "en")).toBe(sections);
  });
  it("conceals a field without removing it, and never one the form needs", () => {
    const out = applyRecordLayout(
      sections,
      layout({ hidden: ["name", "industry"], required: ["locked", "vip"] }),
      "en",
    );
    expect(find(out, "industry").concealed).toBe(true);
    expect(find(out, "name").concealed).toBeUndefined();
    expect(find(out, "locked").required).toBeUndefined();
    expect(find(out, "vip").required).toBeUndefined();
  });
  it("shows and requires fields by rule", () => {
    const rules: RecordLayout["rules"] = [
      { when: "size", is: ["big"], then: "show", field: "revenue" },
      { when: "size", is: ["big"], then: "require", field: "revenue" },
      { when: "missing", is: [], then: "show", field: "industry" },
    ];
    const out = applyRecordLayout(sections, layout({ rules }), "en");
    expect(fieldState(find(out, "revenue"), { size: "" })).toEqual({ shown: false, required: false });
    expect(fieldState(find(out, "revenue"), { size: "big" })).toEqual({ shown: true, required: true });
    // A rule that watches a field this person does not have must not hide anything.
    expect(fieldState(find(out, "industry"), {})).toEqual({ shown: true, required: false });
  });
  it("matches single, multiple, checkbox and any-value conditions", () => {
    expect(ruleMatches({ is: ["a"] }, ["b", "a"])).toBe(true);
    expect(ruleMatches({ is: ["false"] }, false)).toBe(true);
    expect(ruleMatches({ is: ["true"] }, false)).toBe(false);
    expect(ruleMatches({ is: [] }, 0)).toBe(true);
    expect(ruleMatches({ is: [] }, "")).toBe(false);
    expect(ruleMatches({ is: [] }, [])).toBe(false);
  });
  it("applies the same rules on the server, only to fields the person can change", () => {
    const rules: RecordLayout = layout({
      required: ["industry", "locked"],
      limits: { revenue: { min: 10, max: 20 }, name: { min: 3, max: 5 } },
      rules: [
        { when: "size", is: ["big"], then: "require", field: "custom_fields.code" },
        { when: "size", is: ["big"], then: "show", field: "revenue" },
      ],
    });
    const check = (values: Record<string, unknown>) =>
      recordLayoutErrors(rules, values, (field) => field !== "locked", text);
    expect(check({ size: "big", revenue: 5, name: "ab" })).toEqual({
      industry: "required",
      "custom_fields.code": "required",
      revenue: "min10",
      name: "short3",
    });
    expect(check({ size: null, industry: "x", revenue: 99, name: "abcdef" })).toEqual({ name: "long5" });
    expect(check({ size: "big", industry: "x", revenue: 21, name: "abc", "custom_fields.code": "1" })).toEqual({
      revenue: "max20",
    });
    expect(recordLayoutErrors(null, {}, () => true, text)).toEqual({});
  });
  it("sends quick edits that touch a conditional rule to the full form", () => {
    const rules = layout({ rules: [{ when: "size", is: ["big"], then: "require", field: "revenue" }] });
    expect(quickEditNeedsForm(rules, { size: "big" })).toBe(true);
    expect(quickEditNeedsForm(rules, { revenue: null })).toBe(true);
    expect(quickEditNeedsForm(rules, { revenue: 5 })).toBe(false);
    expect(quickEditNeedsForm(rules, { size: "small" })).toBe(false);
    expect(quickEditNeedsForm(null, { size: "big" })).toBe(false);
  });
  it("orders the record page like the form and leaves out concealed fields", () => {
    const rows = [{ field: "email" }, { field: "phone" }, { field: undefined }, { field: "website" }];
    expect(
      arrangeDetails(rows, layout({ sections: [{ title: "A", fields: ["website", "phone"] }], hidden: ["email"] })),
    ).toEqual([{ field: "website" }, { field: "phone" }, { field: undefined }]);
  });
  it("refuses layouts that would trap someone or do nothing", () => {
    const fields = layoutFields(sections, "Yes", "No");
    const problem = (part: Partial<RecordLayout>) => layoutProblem(layout(part), fields);
    expect(problem({ hidden: ["name"] })).toBe("needed");
    expect(problem({ rules: [{ when: "size", is: [], then: "show", field: "name" }] })).toBe("needed");
    expect(problem({ required: ["vip"] })).toBe("checkbox");
    expect(problem({ limits: { size: { min: 1 } } })).toBe("limit");
    expect(
      problem({ hidden: ["industry"], rules: [{ when: "size", is: [], then: "require", field: "industry" }] }),
    ).toBe("hiddenRule");
    expect(problem({ required: ["nothing"] })).toBe("unknown");
    expect(problem({ hidden: ["industry"], required: ["revenue"], limits: { revenue: { min: 1 } } })).toBeNull();
    const valid = (part: object) => recordLayoutSchema.safeParse({ ...emptyLayout, ...part }).success;
    expect(valid({ hidden: ["a"], required: ["a"] })).toBe(false);
    expect(valid({ limits: { a: { min: 5, max: 4 } } })).toBe(false);
    expect(valid({ rules: [{ when: "a", is: [], then: "show", field: "a" }] })).toBe(false);
    expect(valid({ extra: true })).toBe(false);
  });
  it("opens every field for editing, including ones added since the layout was saved", () => {
    const fields = layoutFields(sections, "Yes", "No");
    const opened = editableLayout(
      layout({
        sections: [{ title: "Custom", fields: ["industry", "gone"] }],
        hidden: ["name", "gone"],
        rules: [{ when: "gone", is: [], then: "show", field: "industry" }],
      }),
      fields,
      "Details",
    );
    expect(opened.sections.flatMap((section) => section.fields).sort()).toEqual(fields.map(({ name }) => name).sort());
    expect(opened.sections[0]).toEqual({ title: "Custom", fields: ["industry", "custom_fields.code"] });
    expect(opened).toMatchObject({ hidden: [], rules: [] });
    expect(recordLayoutSchema.safeParse(opened).success).toBe(true);
  });
  it("draws the editor in both languages with every message present", () => {
    const fields = layoutFields(sections, "Yes", "No");
    const saved = layout({
      hidden: ["industry"],
      limits: { revenue: { min: 1 } },
      rules: [
        { when: "size", is: ["big"], then: "require", field: "revenue" },
        { when: "revenue", is: [], then: "show", field: "vip" },
      ],
    });
    for (const locale of ["en", "ar"]) {
      const html = draw(
        createElement(RecordLayoutEditor, { entity: "company", role: null, fields, saved, inherited: null }),
        locale,
      );
      expect(html).toContain("Revenue");
      expect(html).not.toContain("recordLayouts.");
    }
  });
});
