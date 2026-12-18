// Applies supabase/migrations/*.sql in order to DATABASE_URL, recording each
// file in ajix_meta.schema_migrations so it is applied exactly once. The final
// privilege-hardening migration (…9000_function_grants.sql) is idempotent and
// re-applied on every run. Alternative: `npx supabase db push`.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import pg from "pg";
import { arg, loadEnv, requireEnv } from "./lib/env.mjs";

loadEnv();
requireEnv("DATABASE_URL");
const dir = join(process.cwd(), "supabase", "migrations");
const files = readdirSync(dir)
  .filter((f) => /^\d+_[a-z0-9_]+\.sql$/.test(f))
  .sort();
const dryRun = arg("dry-run") === "true";
const client = new pg.Client({
  connectionString: process.env.DATABASE_URL,
  ssl: /localhost|127\.0\.0\.1/.test(process.env.DATABASE_URL) ? false : { rejectUnauthorized: false },
});

await client.connect();
try {
  await client.query("create schema if not exists ajix_meta");
  await client.query(
    "create table if not exists ajix_meta.schema_migrations (name text primary key, applied_at timestamptz not null default now())",
  );
  await client.query("revoke all on schema ajix_meta from public");
  const { rows } = await client.query("select name from ajix_meta.schema_migrations");
  const applied = new Set(rows.map((r) => r.name));
  let count = 0;
  for (const file of files) {
    const always = file.includes("function_grants");
    if (applied.has(file) && !always) continue;
    console.log(`${dryRun ? "[dry-run] would apply" : "Applying"} ${file}`);
    if (dryRun) continue;
    await client.query("begin");
    try {
      await client.query(readFileSync(join(dir, file), "utf8"));
      await client.query(
        "insert into ajix_meta.schema_migrations (name) values ($1) on conflict (name) do update set applied_at = now()",
        [file],
      );
      await client.query("commit");
      count += 1;
    } catch (error) {
      await client.query("rollback");
      console.error(`\nMigration ${file} failed: ${error.message}`);
      process.exit(1);
    }
  }
  console.log(count ? `\nApplied ${count} migration file(s).` : "\nDatabase is up to date.");
} finally {
  await client.end();
}
