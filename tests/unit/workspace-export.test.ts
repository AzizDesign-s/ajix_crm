import { describe, expect, it } from "vitest";
import { csvCell, toCsv } from "@/lib/csv";
import { appendWorkspaceExportPage, planWorkspaceExport } from "@/lib/workspace-export";

const plan = (entity: Parameters<typeof planWorkspaceExport>[0], q: string, fields: string[] = []) =>
  planWorkspaceExport(entity, new URLSearchParams(q), new Set(fields), "actor-id");

describe("workspace CSV", () => {
  it("honors the list's view, additional filters, and default sorts", () => {
    expect(plan("leads", "view=converted&owner=me&sort=score&dir=asc")).toMatchObject({
      view: "converted",
      filters: [["owner", "owner_id", "actor-id"]],
      sort: "score",
      direction: "asc",
    });
    expect(plan("leads", "")).toMatchObject({ view: "active" });
    expect(plan("leads", "owner=unassigned")).toMatchObject({ filters: [["owner", "owner_id", "unassigned"]] });
    expect(plan("companies", "segment=vip&size=large")).toMatchObject({
      filters: [
        ["segment", "segment", "vip"],
        ["size", "size_range", "large"],
      ],
      sort: "name",
      direction: "asc",
    });
    expect(plan("products", "category=abc")).toMatchObject({
      filters: [["category", "category_id", "abc"]],
      direction: "asc",
    });
    expect(plan("contacts", "q=manager")).toMatchObject({ search: ["full_name", "email", "phone", "job_title"] });
  });
  it("does not expose hidden fields through selectors, sorting, or an empty header", () => {
    expect(plan("leads", "owner=me", ["owner_id"])).toEqual({ error: "forbidden" });
    expect(plan("contacts", "sort=email", ["email"])).toEqual({ error: "forbidden" });
    expect(plan("deals", "q=test", ["name"])).toEqual({ error: "forbidden" });
    expect(plan("leads", "view=unlisted")).toEqual({ error: "invalid" });
    const output = plan("leads", "q=test", ["email", "owner_id", "first_name"]);
    expect(output).toMatchObject({ search: ["phone", "company_name"] });
    if ("headers" in output && output.headers) {
      const empty = toCsv(
        output.headers.map((key) => ({ key, label: key })),
        [],
      );
      for (const key of ["email", "owner", "first_name", "last_name"]) expect(empty).not.toContain(key);
    } else throw new Error("Unexpected restricted export rejection");
  });
  it("can continue below the requested API page size but rejects duplicates and missing rows", () => {
    const rows = [{ id: "a" }];
    const seen = new Set(["a"]);
    expect(appendWorkspaceExportPage(rows, seen, [{ id: "b" }], 3)).toBe(true);
    expect(appendWorkspaceExportPage(rows, seen, [], 3)).toBe(false);
    expect(appendWorkspaceExportPage(rows, seen, [{ id: "a" }], 3)).toBe(false);
    expect(appendWorkspaceExportPage(rows, seen, [{ id: "c" }, { id: "d" }], 3)).toBe(false);
    expect(appendWorkspaceExportPage(rows, seen, [{ id: "c" }], 3)).toBe(true);
  });
  it("neutralizes formula cells even behind leading whitespace and escapes CSV", () => {
    expect(csvCell("  =9+9")).toBe("'  =9+9");
    expect(csvCell("\u200B+123")).toBe("'\u200B+123");
    expect(csvCell('Jane, "JJ"')).toBe('"Jane, ""JJ"""');
  });
});
