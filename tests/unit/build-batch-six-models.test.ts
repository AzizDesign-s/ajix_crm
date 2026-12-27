import { describe, expect, it, vi } from "vitest";
import {
  pinnedPresets,
  presetList,
  presetRequest,
  shouldOpenDefault,
} from "@/components/data-table/workspace-preset-model";
import { goalAllowed, goalInput, unallocated } from "@/features/reports/workspace-goal-model";
import { compareReportRows, previousReportPeriod } from "@/features/reports/workspace-report-comparison-model";
import { reportRowHref, type DrilldownContext } from "@/features/reports/workspace-report-drilldown";
import { workspaceReportRange } from "@/features/reports/workspace-report-range-model";
import en from "@/messages/en.json";

vi.mock("server-only", () => ({}));
vi.mock("next-intl/server", () => ({
  getTranslations: async ({ namespace }: { namespace: "reports" | "reportExtras" }) => {
    const find = (key: string) =>
      key.split(".").reduce<unknown>((node, part) => (node as Record<string, unknown>)?.[part], en[namespace]);
    const t = (key: string) => String(find(key) ?? key);
    return Object.assign(t, { has: (key: string) => find(key) !== undefined });
  },
}));

const id = "11111111-1111-4111-8111-111111111111";
const other = "22222222-2222-4222-8222-222222222222";
const row = { id, name: "Hot", available: true, is_default: true, is_pinned: true };
const list = presetList.parse({ can_share: false, own: [row], shared: [], teams: null, roles: null });
const custom = workspaceReportRange({ range: "custom", from: "2026-03-01", to: "2026-03-31" }, "won_lost")!;

describe("presets", () => {
  it("opens a default only on a plain, available visit", () => {
    expect(shouldOpenDefault(list, "")).toBe(true);
    expect(shouldOpenDefault(list, "?status=won")).toBe(false);
    expect(shouldOpenDefault({ ...list, own: [{ ...row, available: false }] }, "")).toBe(false);
    expect(shouldOpenDefault(null, "")).toBe(false);
    expect(pinnedPresets({ ...list, own: [{ ...row, available: false }] })).toEqual([]);
  });
  it("rejects malformed requests", () => {
    expect(presetRequest.safeParse({ op: "pin", id }).success).toBe(true);
    for (const bad of [{ op: "pin" }, { op: "list", id }, { op: "share", id, audience: "public", target: null }])
      expect(presetRequest.safeParse(bad).success).toBe(false);
  });
});

describe("report comparison", () => {
  it("uses the equal period immediately before", () => {
    expect(previousReportPeriod(custom)).toEqual({ from: "2026-01-29T00:00:00.000Z", to: "2026-02-28T23:59:59.999Z" });
  });
  it("matches rows on every text column and totals rows that disappeared", () => {
    const now = [
      { outcome: "won", label: "—", count: 6, value: "0.3" },
      { outcome: "lost", label: "—", count: 1, value: "5" },
    ];
    const before = [
      { outcome: "won", label: "—", count: 4, value: "0.1" },
      { outcome: "lost", label: "Price", count: 2, value: "0.2" },
    ];
    const result = compareReportRows(now, before, ["count", "value"], "count");
    expect(result).toMatchObject({ current: 7, previous: 6, change: 1, rows: [4, 0] });
    expect(compareReportRows(now, [], ["count", "value"], "count").relative).toBeNull();
    expect(compareReportRows(now, before, ["count", "value"], "value").previous).toBe(0.3);
  });
});

describe("report drill-down", () => {
  const ctx: DrilldownContext = {
    report: "won_lost",
    period: custom,
    filters: {},
    lists: { leads: true, deals: true, quotations: true, activities: true },
    leadDates: true,
    statuses: [
      { id, name: "New" },
      { id, name: "Same" },
      { id: other, name: "Same" },
    ],
    sources: [],
    owners: [],
  };
  it("builds matching filters and refuses ambiguous or closed lists", () => {
    expect(reportRowHref({ outcome: "won" }, ctx)).toBe("/app/deals?status=won");
    expect(reportRowHref({ label: "New" }, { ...ctx, report: "leads_by_status" })).toBe(
      `/app/leads?view=all&createdFrom=2026-03-01&createdThrough=2026-03-31&status=${id}`,
    );
    expect(reportRowHref({ label: "Same" }, { ...ctx, report: "leads_by_status" })).toBeNull();
    expect(reportRowHref({ outcome: "won" }, { ...ctx, lists: { ...ctx.lists, deals: false } })).toBeNull();
    expect(reportRowHref({ label: "2026-03" }, { ...ctx, report: "forecast" })).toBeNull();
  });
  it("keeps a month inside the report period", () => {
    const period = workspaceReportRange({ range: "custom", from: "2026-02-10", to: "2026-03-05" }, "conversion")!;
    const href = reportRowHref({ label: "2026-02" }, { ...ctx, report: "conversion", period })!;
    expect(href).toContain("createdFrom=2026-02-10&createdThrough=2026-02-28");
  });
});

describe("goals", () => {
  it("leaves existing revenue targets to their own panel", () => {
    expect(goalAllowed("revenue", "month", "team")).toBe(false);
    expect(goalAllowed("revenue", "quarter", "team")).toBe(true);
    expect(goalAllowed("revenue", "year", "organization")).toBe(false);
    expect(goalAllowed("revenue", "month", "pipeline")).toBe(true);
    expect(goalAllowed("leads", "month", "pipeline")).toBe(false);
  });
  it("validates targets and references", () => {
    const goal = { org: id, metric: "leads", period: "month", scope: "team", ref: other, next: false, target: "5" };
    expect(goalInput.safeParse(goal).success).toBe(true);
    for (const bad of [{ target: "0" }, { target: "1.5" }, { target: "-1" }, { ref: null }, { scope: "organization" }])
      expect(goalInput.safeParse({ ...goal, ...bad }).success).toBe(false);
  });
  it("reports what is unallocated without rounding drift", () => {
    expect(unallocated("0.30", "0.10")).toBe(0.2);
    expect(unallocated("100", "150.5")).toBe(-50.5);
    expect(unallocated(null, "5")).toBeNull();
  });
});

describe("report files", { timeout: 20_000 }, () => {
  const input = {
    report: "sales_performance" as const,
    rows: [{ label: "=1+1", won_count: 2, won_value: "1250.50" }],
    period: "2026-03-01 – 2026-03-31",
    organization: { name: "Falcon", currency: "AED" },
  };
  it("writes real numbers and never a formula", async () => {
    const { reportWorkbook } = await import("@/features/reports/report-file");
    const { Workbook } = await import("exceljs");
    const book = new Workbook();
    await book.xlsx.load((await reportWorkbook({ ...input, locale: "en" })).buffer);
    const sheet = book.worksheets[0]!;
    expect(sheet.getRow(4).values).toEqual([undefined, "Name", "Won", "Won value"]);
    expect(sheet.getCell("A5").value).toBe("=1+1");
    expect(sheet.getCell("A5").formula).toBeUndefined();
    expect(sheet.getCell("C5").value).toBe(1250.5);
  });
  it.each(["en", "ar"] as const)("renders a %s PDF", async (locale) => {
    const { reportPdf } = await import("@/features/reports/report-file");
    const bytes = await reportPdf({ ...input, rows: [{ ...input.rows[0], label: "سارة Sara" }], locale });
    expect(Buffer.from(bytes.slice(0, 5)).toString()).toBe("%PDF-");
  });
});
