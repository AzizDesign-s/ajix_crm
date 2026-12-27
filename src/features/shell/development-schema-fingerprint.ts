import "server-only";
import { createHash } from "node:crypto";
import { readdir } from "node:fs/promises";
import { join } from "node:path";
export async function developmentSchemaFingerprint(): Promise<string | null> {
  try {
    const names = (await readdir(join(process.cwd(), "supabase", "migrations")))
      .filter((name) => /^\d{14}_[a-zA-Z0-9_]+\.sql$/.test(name))
      .sort();
    if (!names.length) return null;
    return createHash("sha256").update(names.join("\n"), "utf8").digest("hex");
  } catch {
    return null;
  }
}
