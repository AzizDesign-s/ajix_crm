import { readFileSync } from "node:fs";
import ExcelJS from "exceljs";
import { NextIntlClientProvider } from "next-intl";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  resolveWorkspace: vi.fn(),
  getAccessSummary: vi.fn(),
  rateLimit: vi.fn(),
  createClient: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("@/i18n/navigation", () => ({ Link: "a", useRouter: () => ({ refresh() {} }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh() {}, push() {} }) }));
vi.mock("next-intl/server", () => ({ getTranslations: async () => (key: string) => key }));
vi.mock("@/lib/auth/workspace", () => ({ resolveWorkspace: mocks.resolveWorkspace }));
vi.mock("@/lib/auth/session", () => ({ getAccessSummary: mocks.getAccessSummary }));
vi.mock("@/lib/security/rate-limit", () => ({ rateLimit: mocks.rateLimit }));
vi.mock("@/lib/supabase/server", () => ({ createClient: mocks.createClient }));
vi.mock("@/features/crm/lookups", () => ({
  getAllPipelines: async () => [{ id: "p1", name: "Sales", stages: [{ id: "s1", name: "New" }] }],
  getLeadSources: async () => [],
  getLeadStatuses: async () => [],
  memberNameMap: async () => new Map([["u1", "Sara"]]),
}));
vi.mock("@/features/settings/actions", () => ({ saveDisplayFormats: vi.fn() }));
vi.mock("@/features/imports/actions", () => ({ previewImport: vi.fn(), validateImport: vi.fn(), runImport: vi.fn() }));

import { POST } from "@/app/api/export/workspace/route";
import { FormatPreferencesForm } from "@/components/format-preferences";
import { missingStageFields, resolveDealPlace } from "@/features/imports/deal-stage";
import { ImportWizard } from "@/features/imports/import-wizard";
import { canUseImport, recheckStagedImport } from "@/features/imports/safety";
import { DisplayFormatsForm } from "@/features/settings/display-formats";
import { FullExportButton } from "@/features/settings/full-export-button";
import { workspaceDataTools } from "@/features/settings/workspace-data-management-model";
import { defaultFormats, mergeFormats, workspaceFormats } from "@/lib/format-preferences";
import { FULL_EXPORT_SHEETS, fullExportTable, MAX_FULL_EXPORT_ROWS } from "@/lib/full-workspace-export";
import { IMPORT_FIELDS, mapAndValidateRow, suggestMapping } from "@/lib/import";
import type { WorkspaceContext } from "@/lib/permissions";

const messages = Object.fromEntries(
  ["en", "ar"].map((locale) => [locale, JSON.parse(readFileSync(`src/messages/${locale}.json`, "utf8"))]),
);
const draw = (node: React.ReactNode, locale: string) =>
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

describe("workspace display formats", () => {
  it("changes nothing for a workspace that never chose", () => {
    expect(workspaceFormats({ date_format: "dd/MM/yyyy", display_date: null })).toEqual(defaultFormats);
    expect(workspaceFormats(undefined)).toEqual(defaultFormats);
  });
  it("honours the older date choice until a new one is saved, and ignores unknown values", () => {
    expect(workspaceFormats({ date_format: "yyyy-MM-dd" }).date).toBe("iso");
    expect(workspaceFormats({ date_format: "MM/dd/yyyy", display_date: "auto" }).date).toBe("auto");
    expect(workspaceFormats({ display_date: "x.h24", display_time: "h12", display_number: "dot" })).toMatchObject({
      date: "auto",
    });
  });
  it("lets a personal choice win, field by field", () => {
    expect(
      mergeFormats({ date: "auto", time: "h12", number: "auto" }, { date: "iso", time: "h24", number: "dot" }),
    ).toEqual({ date: "iso", time: "h12", number: "dot" });
  });
  it("draws both forms in both languages", () => {
    const workspace = { date: "iso", time: "h24", number: "dot" } as const;
    for (const locale of ["en", "ar"]) {
      const personal = draw(createElement(FormatPreferencesForm, { saved: defaultFormats, workspace }), locale);
      expect(personal).toContain(messages[locale].formatPreferences.followWorkspace);
      expect(personal).toContain("2026-03-05");
      const form = createElement(DisplayFormatsForm, { initial: workspace, disabled: true });
      expect(draw(form, locale)).not.toContain(messages[locale].formatPreferences.workspaceSave);
    }
  });
});

describe("deal import", () => {
  const stage = (id: string, name: string, kind = "open", required: string[] = []) => ({
    id,
    name,
    name_ar: id + "-ar",
    kind,
    required_fields: required,
  });
  const pipelines = [
    { id: "p2", name: "Projects", is_default: false, stages: [stage("a", "Brief")] },
    {
      id: "p1",
      name: "Sales",
      is_default: true,
      stages: [stage("b", "New"), stage("c", "Offer", "open", ["value", "company_id"]), stage("w", "Won", "won")],
    },
    { id: "p3", name: "Old", is_default: false, archived_at: "2026-01-01", stages: [stage("d", "New")] },
  ];
  it("finds the place for a deal and never guesses", () => {
    expect(resolveDealPlace(pipelines, "", undefined)).toMatchObject({ pipeline_id: "p1", stage_id: "b" });
    expect(resolveDealPlace(pipelines, " projects ", "BRIEF")).toMatchObject({ pipeline_id: "p2", stage_id: "a" });
    expect(resolveDealPlace(pipelines, "Sales", "c-ar")).toMatchObject({ stage_id: "c" });
    expect(resolveDealPlace(pipelines, "Old", "New")).toEqual({ ok: false, reason: "pipeline" });
    expect(resolveDealPlace(pipelines, "Sales", "Won")).toEqual({ ok: false, reason: "stage" });
    expect(resolveDealPlace([...pipelines, { ...pipelines[0]!, id: "p4" }], "Projects", "")).toEqual({
      ok: false,
      reason: "pipeline",
    });
    expect(resolveDealPlace([], "", "")).toEqual({ ok: false, reason: "pipeline" });
  });
  it("knows what a stage still needs", () => {
    expect(missingStageFields(["value", "company_id", "contact_id"], { value: 0, company: "Acme" })).toEqual([
      "value",
      "contact_id",
    ]);
    expect(missingStageFields(["expected_close_date"], { expected_close_date: "2026-03-31" })).toEqual([]);
  });
  it("validates dates and percentages", () => {
    const row = (data: Record<string, unknown>) =>
      mapAndValidateRow("deal", data, Object.fromEntries(Object.keys(data).map((key) => [key, key])));
    expect(row({ name: "A", probability: "40%", expected_close_date: "2026-02-28", value: "AED 1,200.50" })).toEqual({
      data: { name: "A", probability: 40, expected_close_date: "2026-02-28", value: 1200.5 },
      errors: [],
    });
    for (const bad of [
      { expected_close_date: "31/03/2026" },
      { expected_close_date: "2026-02-30" },
      { probability: "101" },
      { probability: "4.5" },
      { contact_email: "x" },
      { value: "-1" },
    ])
      expect(row({ name: "A", ...bad }).errors).toHaveLength(1);
    expect(row({ value: "5" }).errors).toHaveLength(1);
  });
  it("maps its own template and drops anything else from staging", () => {
    const keys = IMPORT_FIELDS.deal.map(({ key }) => key);
    expect(suggestMapping("deal", keys)).toEqual(Object.fromEntries(keys.map((key) => [key, key])));
    expect(recheckStagedImport("deal", { name: "A", stage_id: "x", owner_id: "y", status: "won" })).toEqual({
      name: "A",
    });
  });
  it("needs its own permission", () => {
    const ctx = {
      accessLevel: "write",
      role: { is_superuser: false },
      modules: ["deals", "settings"],
      permissions: { "deals.create": "all", "settings.manage": "all" },
      fieldPermissions: [],
    } as unknown as WorkspaceContext;
    expect(canUseImport(ctx, "deal", true)).toBe(false);
    const allowed = { ...ctx, permissions: { ...ctx.permissions, "deals.import": "all" } } as WorkspaceContext;
    expect(canUseImport(allowed, "deal", true)).toBe(true);
    expect(workspaceDataTools(allowed, "full")).toEqual([
      { module: "deals", importHref: "/app/deals/import", exportHref: null },
    ]);
    expect(
      canUseImport(
        { ...allowed, fieldPermissions: [{ entity: "deal", field: "value", access: "read" }] },
        "deal",
        true,
      ),
    ).toBe(false);
  });
  it("explains its rules in both languages", () => {
    for (const locale of ["en", "ar"])
      expect(draw(createElement(ImportWizard, { entity: "deal", doneHref: "/app/deals" }), locale)).toContain(
        "2026-03-31",
      );
  });
});

describe("full workspace export", () => {
  const names = {
    owner_id: new Map([["u1", "Sara"]]),
    status_id: new Map<string, string>(),
    source_id: new Map<string, string>(),
    pipeline_id: new Map<string, string>(),
    stage_id: new Map<string, string>(),
  };
  it("adds names beside identifiers and one column per custom field", () => {
    const table = fullExportTable(
      "id,owner_id,custom_fields",
      [
        { id: "1", owner_id: "u1", custom_fields: { b: 2 } },
        { id: "2", owner_id: null, custom_fields: { a: ["x"] } },
      ],
      names,
    );
    expect(table.header).toEqual(["id", "owner_id", "owner", "custom.a", "custom.b"]);
    expect(table.rows[0]).toEqual({ id: "1", owner_id: "u1", owner: "Sara", "custom.a": null, "custom.b": 2 });
    expect(table.rows[1]).not.toHaveProperty("custom_fields");
  });
  it("draws the button in both languages", () => {
    for (const locale of ["en", "ar"])
      expect(draw(createElement(FullExportButton), locale)).toContain(messages[locale].fullExport.action);
  });

  const url = "http://127.0.0.1:3188/api/export/workspace";
  const post = (origin = "http://127.0.0.1:3188") =>
    POST(new Request(url, { method: "POST", headers: { origin, "content-type": "application/json" }, body: "{}" }));
  const code = async (response: Response) => (await response.json()).error.code;
  const rpc = vi.fn();
  /** A small stand-in database: one deal, everything else empty. */
  const database = (count = 1, stored = 1) => ({
    rpc,
    from: (table: string) => {
      const rows =
        table === "deals"
          ? Array.from({ length: stored }, (_, i) => ({ id: "d" + i, name: "=1+1", owner_id: "u1", stage_id: "s1" }))
          : [];
      let head = false;
      let after = "";
      const query = {
        select: (_columns: string, options?: { head?: boolean }) => ((head = Boolean(options?.head)), query),
        eq: () => query,
        is: () => query,
        order: () => query,
        limit: () => query,
        gt: (_column: string, id: string) => ((after = id), query),
        then: (done: (value: unknown) => unknown) =>
          done(head ? { count: table === "deals" ? count : 0, error: null } : { data: after ? [] : rows, error: null }),
      };
      return query;
    },
  });
  beforeEach(() => {
    rpc.mockReset().mockResolvedValue({ error: null });
    mocks.rateLimit.mockReset().mockResolvedValue(true);
    mocks.getAccessSummary.mockReset().mockResolvedValue({ aal: "aal2" });
    mocks.createClient.mockReset().mockResolvedValue(database());
    mocks.resolveWorkspace.mockReset().mockResolvedValue({
      ok: true,
      ctx: { userId: "u1", organization: { id: "o1", name: "Falcon" }, role: { is_superuser: true } },
    });
  });
  it("refuses other sites, other roles, sign-ins without two factors and repeated use", async () => {
    expect((await post("https://evil.example")).status).toBe(403);
    mocks.getAccessSummary.mockResolvedValueOnce({ aal: "aal1" });
    expect(await code(await post())).toBe("two_factor_required");
    mocks.rateLimit.mockResolvedValueOnce(false);
    expect(await code(await post())).toBe("rate_limited");
    mocks.resolveWorkspace.mockResolvedValueOnce({
      ok: true,
      ctx: { userId: "u2", organization: { id: "o1" }, role: { is_superuser: false } },
    });
    expect(await code(await post())).toBe("forbidden");
    mocks.resolveWorkspace.mockResolvedValueOnce({ ok: false, status: 401 });
    expect((await post()).status).toBe(401);
    expect(mocks.createClient).not.toHaveBeenCalled();
  });
  it("hands over a file only when it is complete and recorded", async () => {
    mocks.createClient.mockResolvedValueOnce(database(2, 1));
    expect(await code(await post())).toBe("export_incomplete");
    mocks.createClient.mockResolvedValueOnce(database(MAX_FULL_EXPORT_ROWS + 1));
    expect(await code(await post())).toBe("export_too_large");
    expect(rpc).not.toHaveBeenCalled();
    rpc.mockResolvedValueOnce({ error: { code: "42501" } });
    expect(await code(await post())).toBe("export_audit_failed");

    const response = await post();
    expect(response.status).toBe(200);
    expect(rpc).toHaveBeenLastCalledWith("workspace_log_full_export", {
      p_org: "o1",
      p_counts: expect.objectContaining({ deals: 1, leads: 0 }),
    });
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(await response.arrayBuffer());
    expect(workbook.worksheets.map(({ name }) => name)).toEqual(["about", ...FULL_EXPORT_SHEETS.map(({ key }) => key)]);
    const deals = workbook.getWorksheet("deals")!;
    const header = deals.getRow(1).values as string[];
    const value = (key: string) => deals.getRow(2).getCell(header.indexOf(key)).value;
    expect([value("name"), value("owner"), value("stage")]).toEqual(["=1+1", "Sara", "New"]);
  });
});
