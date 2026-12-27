import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { accessFieldName, permissionName } from "@/features/roles/access-names";
import ar from "@/messages/ar.json";
import en from "@/messages/en.json";

const translator = (messages: unknown) => {
  const find = (key: string) =>
    key.split(".").reduce<unknown>((value, part) => (value as Record<string, unknown> | undefined)?.[part], messages);
  return Object.assign((key: never) => find(key) as string, { has: (key: never) => typeof find(key) === "string" });
};
const english = translator(en.accessNames);
const arabic = translator(ar.accessNames);

describe("permission and field names", () => {
  it("names every permission the migrations create, in both languages", () => {
    const folder = "supabase/migrations/";
    const keys = new Set<string>();
    for (const file of readdirSync(folder)) {
      const sql = readFileSync(folder + file, "utf8");
      for (const insert of sql.matchAll(/insert into (?:public\.)?permissions\b[\s\S]*?;\s*\n/gi))
        for (const row of insert[0].matchAll(/\(\s*'([a-z_]+\.[a-z_]+)'/g)) keys.add(row[1]!);
    }
    expect(keys.size).toBeGreaterThan(60);
    for (const key of keys) {
      expect(permissionName(english, key), key).not.toBe(key);
      expect(permissionName(arabic, key), key).toMatch(/[\u0600-\u06ff]/);
    }
  });

  it("names record fields and keeps unknown ones readable", () => {
    expect(accessFieldName(english, "lead.phone")).toBe("Lead: Phone");
    expect(accessFieldName(arabic, "lead.phone")).toBe("العميل المحتمل: الهاتف");
    expect(accessFieldName(english, "lead.custom_9")).toBe("Lead: custom_9");
    expect(permissionName(english, "future.thing", "Stored text")).toBe("Stored text");
  });
});
