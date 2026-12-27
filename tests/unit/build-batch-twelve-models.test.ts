import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { NextIntlClientProvider } from "next-intl";
import { describe, expect, it, vi } from "vitest";
import { decodeRecordLayout } from "@/components/data-table/record-column-visibility-model";
import { fittedRecordWidth, maxRecordWidth, minRecordWidth } from "@/components/data-table/record-column-widths-model";
import {
  recordLayoutQuery,
  recordTimelineDays,
  recordTimelineFields,
  recordTimelineQuery,
  recordTimelineView,
} from "@/components/data-table/record-layout-model";
import { Breadcrumb } from "@/components/ui/page-header";
import { cleanPanelOptions } from "@/features/dashboard/workspace-widget-layout";
import { workspaceSectionPages, workspaceSections } from "@/features/shell/section-nav-model";
import { sectionNavFor } from "@/features/shell/section-nav-path";
import type { WorkspaceContext } from "@/lib/permissions";
import ar from "@/messages/ar.json";
import en from "@/messages/en.json";

vi.mock("@/i18n/navigation", () => ({
  Link: ({ href, children }: { href: string; children: ReactNode }) => createElement("a", { href }, children),
}));

const context = (over: Record<string, unknown> = {}) =>
  ({
    role: { is_superuser: false },
    membership: { team_id: null },
    fieldPermissions: [],
    permissions: {},
    modules: ["leads", "deals", "pipelines", "reports", "team", "roles", "products", "settings"],
    accessLevel: "write",
    ...over,
  }) as unknown as WorkspaceContext;
const message = (messages: unknown, key: string) =>
  key.split(".").reduce<unknown>((node, part) => (node as Record<string, unknown> | undefined)?.[part], messages);

describe("record timeline", () => {
  const columns = [
    { key: "name", label: "Name", type: "link", sortable: true },
    { key: "created_at", label: "Created", type: "relative", sortable: true },
    { key: "seen_at", label: "Seen", type: "datetime" },
  ];
  it("offers only dates the server can sort, without repeating one", () => {
    const fields = recordTimelineFields(columns, [
      { key: "created_at", label: "Again" },
      { key: "closed_on", label: "Closed" },
    ]);
    expect(fields.map(({ key }) => key)).toEqual(["created_at", "closed_on"]);
    expect(recordTimelineFields([columns[0]!])).toEqual([]);
  });
  it("needs the list to be ordered by the date it follows", () => {
    const fields = recordTimelineFields(columns);
    const query = new URLSearchParams("layout=timeline");
    expect(recordTimelineView(fields, query, "created_at")?.key).toBe("created_at");
    expect(recordTimelineView(fields, query, "name")).toBeNull();
    expect(recordTimelineView(fields, new URLSearchParams("layout=timeline&layout=cards"), "created_at")).toBeNull();
  });
  it("keeps filters, starts at the first page and can be left again", () => {
    const query = new URLSearchParams(
      recordTimelineQuery(new URLSearchParams("q=Dubai&page=4&sort=name"), "created_at"),
    );
    expect(Object.fromEntries(query)).toEqual({ q: "Dubai", sort: "created_at", dir: "desc", layout: "timeline" });
    expect(new URLSearchParams(recordLayoutQuery(query, false)).has("layout")).toBe(false);
  });
  it("splits days in the workspace time zone and keeps undated rows apart", () => {
    const rows = [
      { id: "a", at: "2026-12-25T21:00:00Z" },
      { id: "b", at: "2026-12-25T19:00:00Z" },
      { id: "c", at: "2026-12-24" },
      { id: "d", at: null },
      { id: "e", at: "not a date" },
    ];
    const days = recordTimelineDays(rows, "at", "Asia/Dubai");
    expect(days.map(({ day, rows: entries }) => [day, entries.map(({ id }) => id)])).toEqual([
      ["2026-12-26", ["a"]],
      ["2026-12-25", ["b"]],
      ["2026-12-24", ["c"]],
      [null, ["d", "e"]],
    ]);
  });
});

describe("column sizing and frozen columns", () => {
  it("fits the widest content inside the allowed range", () => {
    expect(fittedRecordWidth([90, 200.2, Number.NaN], 4)).toBe(205);
    expect(fittedRecordWidth([10])).toBe(minRecordWidth);
    expect(fittedRecordWidth([5000])).toBe(maxRecordWidth);
    expect(fittedRecordWidth([])).toBe(minRecordWidth);
  });
  it("keeps one leading frozen column and ignores values that are not true", () => {
    const allowed = new Set(["status"]);
    const both = decodeRecordLayout('{"frozenName":true,"frozenActions":true,"pinnedStart":"status"}', allowed);
    expect(both).toMatchObject({ frozenName: true, frozenActions: true });
    expect(both).not.toHaveProperty("pinnedStart");
    const none = decodeRecordLayout('{"frozenName":"yes","frozenActions":1}', allowed);
    expect(none).not.toHaveProperty("frozenName");
    expect(none).not.toHaveProperty("frozenActions");
  });
});

describe("section navigation", () => {
  const id = "0f8fad5b-d9cb-469f-a165-70867728950e";
  const sections = (over: Record<string, unknown>, verified = true) =>
    workspaceSections(context(over), verified, (key) => key);

  it("has a trail for every second-level page that does not draw its own", () => {
    const root = join(process.cwd(), "src/app/[locale]/(workspace)/app");
    const missing: string[] = [];
    const walk = (folder: string, parts: string[]) => {
      const page = join(folder, "page.tsx");
      if (parts.length > 1 && existsSync(page) && !readFileSync(page, "utf8").includes("readcrumb")) {
        const names = parts.includes("[[...section]]")
          ? workspaceSectionPages.find(({ area }) => area === "/app/settings")!.pages.map(({ path }) => path)
          : ["/app/" + parts.map((part) => (part.startsWith("[") ? id : part)).join("/")];
        for (const path of names) if (sectionNavFor(sections({}), path).trail.length !== 2) missing.push(path);
      }
      for (const name of readdirSync(folder))
        if (statSync(join(folder, name)).isDirectory()) walk(join(folder, name), [...parts, name]);
    };
    walk(root, []);
    expect(missing).toEqual([]);
  });
  it("names every section and page in both languages", () => {
    for (const { label, pages } of workspaceSectionPages)
      for (const key of [label, ...pages.map((page) => page.label)])
        for (const messages of [en, ar]) expect(message(messages, key), key).toEqual(expect.any(String));
  });
  it("points only at pages that exist", () => {
    for (const { pages } of workspaceSectionPages)
      for (const { path, tab } of pages)
        if (tab)
          expect(existsSync(join(process.cwd(), "src/app/[locale]/(workspace)", path, "page.tsx")), path).toBe(true);
  });
  it("shows only the tabs a person may open", () => {
    const tabs = (over: Record<string, unknown>, path: string, verified?: boolean) =>
      sectionNavFor(sections(over, verified), path).tabs.map(({ href }) => href);
    expect(tabs({}, "/app/roles")).toEqual([]);
    const manager = { permissions: { "roles.manage": "all", "roles.read": "all" } };
    expect(tabs(manager, "/app/roles", true)).toEqual(["/app/roles", "/app/roles/compare"]);
    expect(tabs(manager, "/app/roles", false)).toEqual([]);
    const hidden = { fieldPermissions: [{ entity: "lead", field: "status_id", access: "hidden" }] };
    expect(tabs({}, "/app/leads")).toContain("/app/leads/aging");
    expect(tabs(hidden, "/app/leads")).toEqual([]);
    expect(tabs({ modules: ["deals"] }, "/app/deals")).toEqual([]);
    expect(sections({ accessLevel: "none" })).toEqual([]);
  });
  it("leaves record pages and unknown addresses alone", () => {
    expect(sectionNavFor(sections({}), "/app/leads/" + id)).toEqual({ trail: [], tabs: [] });
    expect(sectionNavFor(sections({}), "/app/team/" + id).trail[0]).toEqual({ label: "nav.team", href: "/app/team" });
    expect(sectionNavFor(sections({}), "/app/team/not-a-record").trail).toEqual([]);
  });
  it("announces the trail in the reader's language", () => {
    const html = renderToStaticMarkup(
      createElement(
        NextIntlClientProvider,
        { locale: "ar", messages: ar, timeZone: "Asia/Dubai" } as never,
        createElement(Breadcrumb, { items: [{ label: "أ", href: "/app/team" }, { label: "ب" }] }),
      ),
    );
    expect(html).toContain('aria-label="مسار التنقل"');
    expect(html).toContain('aria-current="page"');
  });
});

describe("stacked charts", () => {
  it("is offered only where a total has real parts", () => {
    expect(cleanPanelOptions("lead-sources", { chart: "stacked" })).toEqual({ chart: "stacked" });
    expect(cleanPanelOptions("lead-conversion~2", { chart: "stacked" })).toEqual({ chart: "stacked" });
    expect(cleanPanelOptions("won-trend", { chart: "stacked" })).toBeNull();
    expect(cleanPanelOptions("pipeline", { chart: "stacked" })).toBeNull();
  });
});
