import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { auditAreas } from "@/features/settings/workspace-audit-changes";

describe("audit log areas", () => {
  it("puts every record type the database logs for an organization in an area", () => {
    const covered = new Set<string>(Object.values(auditAreas).flat());
    const logged = new Set<string>();
    for (const file of readdirSync("supabase/migrations")) {
      const sql = readFileSync("supabase/migrations/" + file, "utf8");
      for (const [, type] of sql.matchAll(
        /log_audit\(\s*'organization'\s*,\s*[^,]+,\s*'[^']*'(?:\s*\|\|\s*\w+)?\s*,\s*'([a-z_]+)'/g,
      ))
        logged.add(type!);
    }
    expect(logged.size).toBeGreaterThan(30);
    expect([...logged].filter((type) => !covered.has(type)).sort()).toEqual([]);
  });

  it("puts each record type in one area only", () => {
    const all = Object.values(auditAreas).flat();
    expect(new Set(all).size).toBe(all.length);
  });
});
