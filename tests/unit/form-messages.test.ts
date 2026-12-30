import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { timelineDisplayRows, type TimelineEntry } from "@/features/records/timeline-filter-model";
import { hasActionMessage } from "@/lib/action-messages";
import { messageKey } from "@/lib/message-key";
import { dealSchema, leadSchema } from "@/lib/validation/schemas";
import en from "@/messages/en.json";

const messages = (
  schema: { safeParse: (v: unknown) => { error?: { issues: { message: string }[] } } },
  value: unknown,
) => schema.safeParse(value).error?.issues.map((issue) => issue.message) ?? [];

describe("form messages", () => {
  it("never shows the validation library's own wording", () => {
    const found = [
      ...messages(leadSchema, { first_name: "x".repeat(101), score: 150, priority: "none" }),
      ...messages(leadSchema, { score: 1.5, estimated_value: 1.005 }),
      ...messages(dealSchema, {}),
    ];
    expect(found).toContain("Use 100 characters or fewer");
    expect(found).toContain("Must be 100 or less");
    expect(found).toContain("Choose a valid option");
    expect(found.join()).not.toMatch(/expected|invalid input|too (big|small)/i);
    expect(found.filter((text) => !hasActionMessage(text))).toEqual([]);
  });

  it("translates every message written in the shared schemas and file checks, under a key the browser can find", () => {
    const schemas = readFileSync("src/lib/validation/schemas.ts", "utf8");
    const files = readFileSync("src/lib/files.ts", "utf8");
    const texts = [
      ...[...schemas.matchAll(/"([A-Z][^"\n]* [^"\n]+)"/g)].map((m) => m[1]!),
      ...[...files.matchAll(/return "([^"]+)"/g)].map((m) => m[1]!),
    ];
    expect(texts.length).toBeGreaterThan(20);
    expect(texts.filter((text) => !hasActionMessage(text))).toEqual([]);
    const catalog = en.actionMessages as Record<string, string>;
    expect(
      texts.filter((text) => ![text, text.replace(/\d+/, "{n}")].some((t) => catalog[messageKey(t)] === t)),
    ).toEqual([]);
  });
});

describe("timeline wording", () => {
  const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
  const entry: TimelineEntry = {
    kind: "change",
    id: null,
    at: "2026-12-27T10:00:00Z",
    subtype: "leads.update",
    title: null,
    body: null,
    status: null,
    actor_id: null,
    changes: {
      stage_entered_at: { from: null, to: "2026-12-27T10:00:00Z" },
      status_id: { from: id(1), to: id(2) },
      qualified_at: { from: null, to: "2026-12-27T10:00:00Z" },
      priority: { from: "low", to: "high" },
      custom_fields: { from: {}, to: { a: 1 } },
    },
  };
  it("uses names and translated words, never identifiers or stored codes", () => {
    const [row] = timelineDisplayRows(
      [entry],
      { [id(1)]: "New" },
      {
        notes: "",
        system: "System",
        activityType: (type) => type,
        action: (verb) => (verb === "update" ? "Record updated" : null),
        field: (name) => (name === "status_id" ? "Status" : null),
        value: (code) => ({ low: "Low", high: "High" })[code] ?? null,
        time: () => "27 Dec",
      },
    );
    expect(row?.title).toBe("Record updated");
    expect(row?.changes).toEqual([
      { field: "Status", from: "New", to: "—" },
      { field: "qualified at", from: "—", to: "27 Dec" },
      { field: "priority", from: "Low", to: "High" },
      { field: "custom fields", from: "—", to: "—" },
    ]);
  });
});
