// Applies each migration exactly once. Dry-run is read-only and historical
// ledger gaps must be reconciled before a mutating run.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import pg from "pg";
import { arg, loadEnv, requireEnv } from "./lib/env.mjs";
import { migrationPlan } from "./lib/migration-plan.mjs";

// A mistyped preview option must stop here, never fall through to a real run.
if (process.argv.length > 3 || (process.argv[2] && process.argv[2] !== "--dry-run")) {
  console.error("Unknown option. Use --dry-run to preview, or no option to apply.");
  process.exit(1);
}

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
  if (dryRun) await client.query("begin read only");
  else {
    const {
      rows: [{ locked }],
    } = await client.query("select pg_try_advisory_lock(hashtext('ajix.crm.migration.runner')) as locked");
    if (!locked) throw new Error("Another migration runner is active; try again after it finishes.");
  }
  const {
    rows: [state],
  } = await client.query(
    "select to_regclass('ajix_meta.schema_migrations') is not null as ledger_exists, to_regclass('public.organizations') is not null as application_exists",
  );
  const { rows } = state.ledger_exists
    ? await client.query("select name from ajix_meta.schema_migrations")
    : { rows: [] };
  const applied = new Set(rows.map((r) => r.name));
  const plan = migrationPlan(files, applied, {
    ledgerExists: state.ledger_exists,
    applicationExists: state.application_exists,
  });
  if (dryRun) {
    for (const file of plan.pending) console.log(`[dry-run] pending ${file}`);
    if (plan.blocker) {
      console.log(`[dry-run] apply blocked: ${plan.blocker}`);
      if (plan.earlierPending.length) console.log("Earlier pending: " + plan.earlierPending.join(", "));
      if (plan.unknown.length) console.log("Unknown recorded files: " + plan.unknown.join(", "));
    }
    console.log(`[dry-run] ${plan.pending.length} pending migration(s); no writes performed.`);
    await client.query("rollback");
  } else {
    if (plan.blocker) throw new Error(plan.blocker);
    await client.query("create schema if not exists ajix_meta");
    await client.query(
      "create table if not exists ajix_meta.schema_migrations (name text primary key, applied_at timestamptz not null default now())",
    );
    await client.query("revoke all on schema ajix_meta from public");
    let count = 0;
    for (const file of plan.pending) {
      console.log(`Applying ${file}`);
      await client.query("begin");
      try {
        await client.query(readFileSync(join(dir, file), "utf8"));
        await client.query("insert into ajix_meta.schema_migrations (name) values ($1)", [file]);
        await client.query("commit");
        count++;
      } catch (error) {
        await client.query("rollback");
        throw new Error(`Migration ${file} failed: ${error.message}`);
      }
    }
    console.log(count ? `\nApplied ${count} migration file(s).` : "\nDatabase is up to date.");
  }
} catch (error) {
  if (dryRun) await client.query("rollback").catch(() => {});
  console.error(error.message);
  process.exitCode = 1;
} finally {
  await client.end();
}
