import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { recordNeighbours } from "@/components/shared/record-order";
import { matchingOptions } from "@/components/ui/searchable-select";
import { copyableValues, RECORD_COPY_FIELDS } from "@/features/records/record-copy-model";
import { timelineDisplayRows, type TimelineEntry } from "@/features/records/timeline-filter-model";
import {
  parseRules,
  parseUnit,
  QUICK_RULES,
  RULE_FIELDS,
  rulesExpression,
  setRules,
  type RecordRules,
  type RuleTable,
} from "@/lib/record-rules";
import { parseVisibleRecordExport, visibleRecordExportPlan, visibleRecordExportRow } from "@/lib/visible-record-export";
import en from "@/messages/en.json";

const none = new Set<string>();
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const read = (table: RuleTable, rules: RecordRules, hidden = none) =>
  parseRules(new URLSearchParams(setRules("", rules)), table, hidden);
const one = (field: string, op: string, value = "") =>
  ({ mode: "all", groups: [{ mode: "all", rules: [{ field, op, value }] }] }) as RecordRules;

describe("list conditions", () => {
  it("round-trips nested groups and keeps other filters", () => {
    const rules: RecordRules = {
      mode: "any",
      groups: [
        {
          mode: "all",
          rules: [
            { field: "value", op: "min", value: "1000" },
            { field: "status", op: "is_not", value: "lost" },
          ],
        },
        { mode: "all", rules: [{ field: "owner_id", op: "empty", value: "" }] },
      ],
    };
    const url = new URLSearchParams(setRules("q=villa&page=4", rules));
    expect(url.get("q")).toBe("villa");
    expect(url.get("page")).toBe("1");
    expect(parseRules(url, "deals", none)).toEqual({ ok: true, rules });
    expect(rulesExpression("deals", rules, "Asia/Dubai")).toBe(
      "or(and(value.gte.1000,or(status.neq.lost,status.is.null)),and(owner_id.is.null))",
    );
    expect(new URLSearchParams(setRules(url.toString(), null)).has("rules")).toBe(false);
  });

  it("uses whole days in the workspace time zone", () => {
    const text = (op: string, field: string) => rulesExpression("deals", one(field, op, "2026-12-26"), "Asia/Dubai");
    expect(text("from", "created_at")).toBe("and(and(created_at.gte.2026-12-25T20:00:00.000Z))");
    expect(text("until", "created_at")).toBe("and(and(created_at.lt.2026-12-26T20:00:00.000Z))");
    expect(text("until", "expected_close_date")).toBe("and(and(expected_close_date.lte.2026-12-26))");
  });

  it("refuses hidden, unknown and malformed conditions and cannot be escaped by a value", () => {
    expect(read("deals", one("value", "min", "5"), new Set(["currency"])).ok).toBe(false);
    expect(read("deals", one("value", "min", "5"), new Set(["value"])).ok).toBe(false);
    expect(read("deals", one("organization_id", "empty")).ok).toBe(false);
    expect(read("deals", one("constructor", "empty")).ok).toBe(false);
    expect(read("deals", one("value", "min", "5),or(id.not.is.null")).ok).toBe(false);
    expect(read("deals", one("value", "contains", "5")).ok).toBe(false);
    expect(read("contacts", one("job_title", "contains", "()")).ok).toBe(false);
    expect(read("contacts", one("email", "empty", "x")).ok).toBe(false);
    for (const raw of ["", "{", "[]", '{"m":"all","g":[]}', '{"m":"x","g":[{"m":"all","r":[["email","empty",""]]}]}'])
      expect(parseRules(new URLSearchParams([["rules", raw]]), "contacts", none).ok).toBe(false);
    const hostile = one("job_title", "contains", 'a%,b)(or"');
    expect(read("contacts", hostile).ok).toBe(true);
    const expression = rulesExpression("contacts", hostile, "Asia/Dubai")!;
    expect(expression.replace(/^and\(and\(job_title\.ilike\./, "").slice(0, -2)).not.toMatch(/[(),"]/);
  });

  it("offers only quick filters and labels that exist", () => {
    for (const table of Object.keys(RULE_FIELDS) as RuleTable[]) {
      for (const [field, spec] of Object.entries(RULE_FIELDS[table])) {
        expect(en.recordRules.fields).toHaveProperty(field);
        for (const option of spec.options ?? [])
          if (!/^\d/.test(option)) expect(en.recordRules.choice).toHaveProperty(option);
      }
      for (const quick of QUICK_RULES[table]) {
        expect(en.recordRules.quickItem).toHaveProperty(quick.key);
        expect(
          read(table, { mode: "all", groups: [{ mode: "all", rules: quick.rules("2026-12-26") }] }).ok,
          `${table}.${quick.key}`,
        ).toBe(true);
      }
    }
  });

  it("reads one team, department or branch", () => {
    const unit = (value: string) => parseUnit(new URLSearchParams([["unit", value]]));
    expect(unit(`team:${id(1)}`)).toEqual({ ok: true, unit: { kind: "team", id: id(1) } });
    expect(unit(`role:${id(1)}`).ok).toBe(false);
    expect(unit("team:x").ok).toBe(false);
  });
});

describe("visible column exports", () => {
  const body = { expectedCount: 2, filters: "", visibleColumns: ["name", "weighted"], locale: "en", format: "xlsx" };
  it("accepts only columns of that list and blocks hidden sources", () => {
    expect(parseVisibleRecordExport("deals", body)?.format).toBe("xlsx");
    expect(parseVisibleRecordExport("contacts", body)).toBeNull();
    expect(parseVisibleRecordExport("leads", body)).toBeNull();
    expect(parseVisibleRecordExport("deals", { ...body, visibleColumns: ["name", "name"] })).toBeNull();
    expect(parseVisibleRecordExport("deals", { ...body, visibleColumns: ["__proto__"] })).toBeNull();
    expect(parseVisibleRecordExport("deals", { ...body, format: "exe" })).toBeNull();
    expect(visibleRecordExportPlan("deals", ["weighted"], new Set(["probability"]), "en")).toBeNull();
    expect(visibleRecordExportPlan("contacts", ["full_name"], new Set(["last_name"]), "en")).toBeNull();
    expect(visibleRecordExportPlan("contacts", ["full_name", "company_name"], none, "ar")).toEqual({
      projection: ["full_name", "companies(name)"],
      header: [
        { key: "full_name", label: "الاسم" },
        { key: "company_name", label: "الشركة" },
      ],
    });
  });
  it("writes what the list shows and nothing else", () => {
    const labels = {
      owners: new Map([["u1", "Sara"]]),
      stages: new Map([["s1", { name: "Proposal", probability: 50 }]]),
      currency: "AED",
      timezone: "Asia/Dubai",
    };
    const row = visibleRecordExportRow(
      "deals",
      { id: "secret", name: "Villa", value: 1000, currency: "AED", probability: null, stage_id: "s1", owner_id: "u1" },
      ["name", "stage_name", "weighted", "owner_name"],
      "en",
      labels,
    );
    expect(row).toMatchObject({ name: "Villa", stage_name: "Proposal", owner_name: "Sara" });
    expect(row.weighted).toContain("500");
    expect(JSON.stringify(row)).not.toContain("secret");
  });
});

describe("records", () => {
  it("finds neighbours only inside the remembered list", () => {
    const raw = [id(1), id(2), id(3)].join(",");
    expect(recordNeighbours(raw, id(2))).toEqual({ previous: id(1), next: id(3), position: 2, total: 3 });
    expect(recordNeighbours(raw, id(1))?.previous).toBeNull();
    expect(recordNeighbours(raw, id(9))).toBeNull();
    expect(recordNeighbours(`${id(1)},javascript:x`, id(1))).toBeNull();
    expect(recordNeighbours(null, id(1))).toBeNull();
  });
  it("copies shared details without personal or unique ones", () => {
    for (const { fields } of Object.values(RECORD_COPY_FIELDS))
      for (const field of ["first_name", "last_name", "email", "phone", "whatsapp", "sku", "tax_registration_number"])
        expect(fields).not.toContain(field);
    expect(
      copyableValues(
        [
          { name: "owner_id", options: [{ value: "u2" }] },
          { name: "currency", options: [{ value: "AED" }] },
          { name: "pipeline_id", options: [{ value: "p" }] },
          { name: "stage_id", dependsOn: "pipeline_id", groupedOptions: [{ value: "s", group: "p" }] },
          { name: "description" },
        ],
        { owner_id: "left", currency: "AED", pipeline_id: "p", stage_id: "s", description: "", id: "x" },
      ),
    ).toEqual({ currency: "AED", pipeline_id: "p", stage_id: "s" });
  });
  it("searches option labels by every word", () => {
    const options = [
      { value: "1", label: "Al Noor Trading" },
      { value: "2", label: "Noor Design" },
    ];
    expect(matchingOptions(options, "noor al").map(({ value }) => value)).toEqual(["1"]);
    expect(matchingOptions(options, "")).toHaveLength(2);
  });
  it("shows assignments by name, never by identifier", () => {
    const entry = (over: Partial<TimelineEntry>): TimelineEntry => ({
      kind: "change",
      id: null,
      at: "2026-12-26T08:00:00Z",
      subtype: "leads.update",
      title: null,
      body: null,
      status: null,
      actor_id: null,
      changes: null,
      ...over,
    });
    const rows = timelineDisplayRows(
      [
        entry({ changes: { owner_id: { from: id(1), to: id(2) } } }),
        entry({ kind: "file", id: "f", subtype: "removed", title: "plan.pdf" }),
        entry({ changes: { priority: { from: "low", to: "high" } } }),
      ],
      { [id(1)]: "Sara" },
      {
        notes: "Notes",
        system: "System",
        activityType: (type) => type,
        event: (event) => `<${event}>`,
        owner: "Owner",
      },
    );
    expect(rows[0]).toMatchObject({
      kind: "assignment",
      title: "<assignment.changed>",
      changes: [{ field: "Owner", from: "Sara", to: "-" }],
    });
    expect(JSON.stringify(rows)).not.toContain(id(2));
    expect(rows[1]?.title).toBe("<file.removed>: plan.pdf");
    expect(rows[2]?.kind).toBe("change");
  });
});
