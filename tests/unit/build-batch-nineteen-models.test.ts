import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ resolve: vi.fn(), rpc: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next-intl/server", () => ({ getTranslations: async () => (key: string) => key }));
vi.mock("@/lib/auth/workspace", () => ({ resolveWorkspace: mocks.resolve }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ rpc: mocks.rpc }) }));

import { pinnedPresets, presetList, shouldOpenDefault } from "@/components/data-table/workspace-preset-model";
import { automationUsage, automationUsageParts } from "@/features/automation/automation-usage";
import { emptyLayout } from "@/features/customization/record-layout-model";
import { syncWorkspaceDashboard } from "@/features/dashboard/workspace-widget-sync-action";
import { dashboardBrowserKey } from "@/features/dashboard/workspace-widget-layout";
import { importedLeadPlace, importLayoutErrors } from "@/features/imports/layout-rules";
import { restoreDeletedRecord } from "@/features/records/deleted-record-restore-action";

const org = "11111111-1111-4111-8111-111111111111";
const id = "22222222-2222-4222-8222-222222222222";
const ctx = (over: Record<string, unknown> = {}) => ({
  accessLevel: "write",
  userId: id,
  organization: { id: org, currency: "AED", timezone: "Asia/Dubai" },
  role: { is_superuser: true },
  permissions: {},
  modules: ["dashboard", "leads", "deals", "quotations", "activities", "products", "reports"],
  fieldPermissions: [],
  ...over,
});
const messages = {
  required: "required",
  min: (n: number) => `min ${n}`,
  max: (n: number) => `max ${n}`,
  short: (n: number) => `short ${n}`,
  long: (n: number) => `long ${n}`,
};

describe("build batch nineteen", () => {
  beforeEach(() => vi.clearAllMocks());

  it("saves row limits and left-out cards to the account", async () => {
    mocks.resolve.mockResolvedValue({ ok: true, ctx: ctx() });
    const layout = {
      order: ["agenda", "lead-metrics"],
      hidden: [],
      options: { agenda: { rows: 5 }, "lead-metrics": { skip: ["newLeads"] } },
    };
    mocks.rpc.mockResolvedValue({ data: layout, error: null });
    const scope = dashboardBrowserKey(org, id);
    expect(await syncWorkspaceDashboard(scope, "save", layout)).toEqual({ ok: true, layout });
    const wrong = { ...layout, options: { agenda: { rows: 7 } } };
    expect(await syncWorkspaceDashboard(scope, "save", wrong)).toEqual({ ok: false });
    expect(mocks.rpc).toHaveBeenCalledTimes(1);
  });

  it("applies form rules to imports only where a file can fill the field", () => {
    const layout = { ...emptyLayout, required: ["email", "status_id", "address"], limits: { last_name: { min: 3 } } };
    const errors = (record: Record<string, unknown>, editable = (_: string) => true) =>
      importLayoutErrors(layout, "lead", record, editable, messages);
    expect(errors({ first_name: "A", status_id: "s" })).toEqual(["Email: required"]);
    expect(errors({ email: "a@example.test" })).toEqual(["Status: required"]);
    expect(errors({ email: "a@example.test", status_id: "s" })).toEqual([]);
    expect(errors({ status_id: "s" }, (field) => field !== "email")).toEqual([]);
    expect(importLayoutErrors(null, "lead", {}, () => true, messages)).toEqual([]);
  });

  it("places imported leads the same way in the check and the import", () => {
    const statuses = [
      { id: "new", key: "new", name: "New", category: "open", is_default: true },
      { id: "done", key: "converted", name: "Converted", category: "converted", is_default: false },
    ];
    const sources = [
      { id: "web", key: "website", name: "Website" },
      { id: "csv", key: "csv_import", name: "CSV" },
    ];
    expect(importedLeadPlace({ status: "Converted", source: "WEBSITE" }, statuses, sources, "csv")).toEqual({
      status_id: "new",
      source_id: "web",
    });
    expect(importedLeadPlace({}, statuses, sources, "csv")).toEqual({ status_id: "new", source_id: "csv" });
  });

  it("opens an audience's standard view and still reads older lists", () => {
    const row = { id, name: "Team view", available: true, audience: "role", audience_name: "Sales", settings: null };
    const list = presetList.parse({
      can_share: false,
      own: [],
      shared: [{ ...row, is_default: false, is_pinned: false }],
      teams: null,
      roles: null,
    });
    expect(list.shared[0]!.is_standard).toBe(false);
    expect(shouldOpenDefault(list, "")).toBe(false);
    const standard = { ...list, shared: [{ ...list.shared[0]!, is_standard: true }] };
    expect(shouldOpenDefault(standard, "")).toBe(true);
    expect(shouldOpenDefault(standard, "?status=won")).toBe(false);
    expect(pinnedPresets(standard)).toEqual([]);
  });

  it("restores only known record types for people who may change them", async () => {
    mocks.rpc.mockResolvedValue({ data: true, error: null });
    mocks.resolve.mockResolvedValue({ ok: true, ctx: ctx() });
    expect((await restoreDeletedRecord(org, "deals", id)).ok).toBe(true);
    expect((await restoreDeletedRecord(org, "billing_invoices" as "deals", id)).ok).toBe(false);
    expect((await restoreDeletedRecord(id, "deals", id)).ok).toBe(false);
    mocks.resolve.mockResolvedValue({
      ok: true,
      ctx: ctx({ role: { is_superuser: false }, permissions: { "deals.read": "all" } }),
    });
    expect((await restoreDeletedRecord(org, "deals", id)).ok).toBe(false);
    expect(mocks.rpc).toHaveBeenCalledTimes(1);
  });

  it("lists only the outcomes an automation had", () => {
    const usage = automationUsage.parse({ [id]: { succeeded: 3, failed: 0, skipped: 1, waiting: 0 } });
    expect(automationUsageParts(usage[id]!)).toEqual(["succeeded", "skipped"]);
  });
});
