import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { fieldMaxLength } from "@/components/forms/field-max-length";
import { decodeDraft, encodeDraft } from "@/components/forms/record-draft";
import { recordFormOutcome } from "@/components/forms/record-form-outcome";
import { filterNavigation } from "@/components/layouts/navigation-filter";
import type { NavGroup } from "@/config/navigation";
import { recordMetaItems } from "@/features/records/record-meta";
import { settingsSearchEntries } from "@/features/settings/settings-sections";
import { dealSchema, supportTicketSchema } from "@/lib/validation/schemas";

const now = Date.parse("2026-12-26T12:00:00Z");

describe("form drafts", () => {
  const names = ["name", "notes", "custom_fields.size"];
  it("restores only fields the form still has", () => {
    const raw = encodeDraft({ name: "Villa", notes: "", secret: "x", custom_fields: { size: "L" } }, names, now);
    expect(raw).not.toContain("secret");
    expect(decodeDraft(raw, names, now)).toEqual([
      ["name", "Villa"],
      ["custom_fields.size", "L"],
    ]);
    expect(decodeDraft(raw, ["notes"], now)).toBeNull();
  });
  it("ignores empty, damaged and day-old drafts", () => {
    expect(encodeDraft({ name: "" }, names, now)).toBeNull();
    for (const raw of [null, "{", "[]", '{"at":"x","fields":{}}']) expect(decodeDraft(raw, names, now)).toBeNull();
    const old = encodeDraft({ name: "Villa" }, names, now - 25 * 3_600_000);
    expect(decodeDraft(old, names, now)).toBeNull();
  });
});

describe("batch five models", () => {
  it("reads the counter limit from the validation schema itself", () => {
    const limit = fieldMaxLength(supportTicketSchema, "body")!;
    const ticket = { subject: "Subject", category: "general", priority: "normal" };
    expect(supportTicketSchema.safeParse({ ...ticket, body: "a".repeat(limit) }).success).toBe(true);
    expect(supportTicketSchema.safeParse({ ...ticket, body: "a".repeat(limit + 1) }).success).toBe(false);
    expect(fieldMaxLength(dealSchema, "description")).toBeGreaterThan(0);
    expect(fieldMaxLength(dealSchema, "toString")).toBeNull();
  });
  it("stays on the page only when asked", () => {
    const base = { another: false, allowCreateAnother: false, redirectTo: "/app/leads/x" };
    expect(recordFormOutcome({ ...base, stay: true })).toEqual({ kind: "refresh" });
    expect(recordFormOutcome(base)).toEqual({ kind: "navigate", href: "/app/leads/x" });
  });
  it("finds pages by visible name and drops empty groups", () => {
    const nav = [
      { key: "a", labelKey: "a", items: [{ key: "leads" }, { key: "deals" }] },
      { key: "b", labelKey: "b", items: [{ key: "team" }] },
    ] as unknown as NavGroup[];
    expect(filterNavigation(nav, " LEA ", (i) => i.key).flatMap((g) => g.items.map((i) => i.key))).toEqual(["leads"]);
  });
  it("offers settings search only for permitted sections", () => {
    const ctx = (permissions: Record<string, string>) =>
      ({ permissions, role: { is_superuser: false }, modules: [], accessLevel: "write" }) as unknown as Parameters<
        typeof settingsSearchEntries
      >[0];
    expect(settingsSearchEntries(ctx({}))).toEqual([]);
    expect(new Set(settingsSearchEntries(ctx({ "audit.read": "all" })).map((e) => e.section))).toEqual(
      new Set(["audit"]),
    );
  });
  it("hides restricted record details", () => {
    const items = recordMetaItems(
      { created_at: "2026-12-26T10:00:00Z", created_by: "u", updated_by: "gone" },
      {
        visible: (f) => f !== "updated_at",
        names: new Map([["u", "Sara"]]),
        label: (k) => k,
        locale: "en",
        timezone: "Asia/Dubai",
      },
    );
    expect(items.map((i) => i.label)).toEqual(["createdAt", "createdBy", "updatedBy"]);
    expect(items[1]!.value).toBe("Sara");
    expect(items[2]!.value).toBe("—");
  });
});

describe("accent colours", () => {
  const luminance = (hex: string) => {
    const [r, g, b] = [1, 3, 5].map((i) => {
      const c = parseInt(hex.slice(i, i + 2), 16) / 255;
      return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
  };
  const contrast = (a: string, b: string) => {
    const [x, y] = [luminance(a), luminance(b)].sort((m, n) => n - m);
    return (x! + 0.05) / (y! + 0.05);
  };
  const css = readFileSync("src/styles/appearance-preferences.css", "utf8");
  const blocks = [...css.matchAll(/(html(?:\.dark)?)\[data-ajix-accent="(\w+)"\][^{]*\{([^}]*)\}/g)];
  it("keeps readable text for every accent in light and dark", () => {
    expect(blocks).toHaveLength(4);
    for (const [, root, , body] of blocks) {
      const value = (name: string) => new RegExp(`--${name}: (#[0-9a-f]{6});`).exec(body!)![1]!;
      const surfaces = root === "html" ? ["#ffffff", "#eef1f6"] : ["#040a1a", "#0a1428", "#101c34"];
      for (const surface of surfaces) expect(contrast(value("primary"), surface)).toBeGreaterThanOrEqual(4.5);
      for (const fill of ["action-fill", "action-fill-hover"])
        expect(contrast(value("action-fill-foreground"), value(fill))).toBeGreaterThanOrEqual(4.5);
      expect(contrast(value("primary-soft-foreground"), value("primary-soft"))).toBeGreaterThanOrEqual(4.5);
    }
  });
});
