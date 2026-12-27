/**
 * Cross-platform empty disposable migration rehearsal (Windows/macOS/Linux).
 * Never drops or overwrites any database. Explicit local cluster fingerprint
 * is required because Supabase credentials may be present in .env.local.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { spawnSync } from "node:child_process";
import pg from "pg";
import { validateDisposableDatabaseTarget } from "./lib/test-db-target.mjs";

const [name, ...flags] = process.argv.slice(2);
const base = validateDisposableDatabaseTarget(process.env.AJIX_TEST_BASE_DATABASE_URL ?? "", name ?? "");
const expected = process.env.AJIX_TEST_DATA_DIRECTORY?.replaceAll("\\", "/").replace(/\/$/, "");
if (!base || !expected || flags.some((flag) => flag !== "--seed") || flags.length > 1) {
  console.error(
    "Use an explicit loopback AJIX_TEST_BASE_DATABASE_URL, AJIX_TEST_DATA_DIRECTORY, unused ajix_*_qa database name, optionally --seed.",
  );
  process.exit(1);
}

const adminUrl = new URL(base);
adminUrl.pathname = "/postgres";
const newUrl = new URL(base);
newUrl.pathname = "/" + name;
const admin = new pg.Client({ connectionString: adminUrl.toString(), ssl: false });
let created = false;
try {
  await admin.connect();
  const path = (await admin.query("show data_directory")).rows[0]?.data_directory
    ?.replaceAll("\\", "/")
    .replace(/\/$/, "");
  if (path !== expected)
    throw new Error("Local PostgreSQL cluster does not match the explicitly provided disposable directory.");
  const existing = await admin.query("select 1 from pg_database where datname=$1", [name]);
  if (existing.rowCount)
    throw new Error("The named database already exists. Choose a new disposable database; nothing was overwritten.");
  // validateDisposableDatabaseTarget only permits lower-case ASCII, digits,
  // and underscores in known test names; no SQL is interpolated from secrets.
  await admin.query(`create database "${name}"`);
  created = true;
} finally {
  await admin.end();
}
if (!created) process.exit(1);

const connectionString = newUrl.toString();
const test = new pg.Client({ connectionString, ssl: false });
try {
  await test.connect();
  await test.query(readFileSync(resolve("tests/db/supabase-stub.sql"), "utf8"));
} finally {
  await test.end();
}

function migrate(args = []) {
  const run = spawnSync(process.execPath, ["scripts/db-migrate.mjs", ...args], {
    env: { ...process.env, DATABASE_URL: connectionString, APP_ENV: "development" },
    stdio: "inherit",
  });
  if (run.error || run.status !== 0)
    throw new Error("Disposable migration rehearsal failed; database retained for diagnosis.");
}
migrate();

const seeded = flags.includes("--seed");
const verify = new pg.Client({ connectionString, ssl: false });
try {
  await verify.connect();
  if (seeded) {
    await verify.query("begin");
    try {
      await verify.query(
        "insert into auth.users (email,email_confirmed_at) select e,now() from unnest(array['admin@ajix.dev','owner@falcon.dev','manager@falcon.dev','sara@falcon.dev','rahul@falcon.dev','owner@oasis.dev','omar@oasis.dev','owner@nimbus.dev']) e",
      );
      await verify.query("set local ajix.allow_dev_seed='on'");
      await verify.query(readFileSync(resolve("supabase/seed.sql"), "utf8"));
      await verify.query("commit");
    } catch (error) {
      await verify.query("rollback");
      throw error;
    }
  }
  const count = (await verify.query("select count(*)::integer as count from ajix_meta.schema_migrations")).rows[0]
    .count;
  console.log(
    `Created new local disposable database "${name}" with ${count} migration entries${seeded ? " and fictional fixtures" : ""}.`,
  );
} finally {
  await verify.end();
}
migrate(["--dry-run"]);
