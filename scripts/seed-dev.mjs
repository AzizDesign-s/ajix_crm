// Loads fictional demo data for LOCAL DEVELOPMENT ONLY.
// Safety: refuses to run when APP_ENV/NODE_ENV is production, and refuses
// non-local Supabase projects unless --allow-remote is passed (staging only).
// Passwords are random per run (or DEV_SEED_PASSWORD) — never fixed.
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import pg from "pg";
import { arg, isProduction, loadEnv, requireEnv } from "./lib/env.mjs";
import { adminClient, findUserByEmail } from "./lib/supabase-admin.mjs";

loadEnv();
if (isProduction()) {
  console.error("Refusing to seed: APP_ENV/NODE_ENV is production.");
  process.exit(1);
}
requireEnv("DATABASE_URL", "NEXT_PUBLIC_SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY");
const local =
  /localhost|127\.0\.0\.1/.test(process.env.NEXT_PUBLIC_SUPABASE_URL) &&
  /localhost|127\.0\.0\.1/.test(process.env.DATABASE_URL);
if (!local && arg("allow-remote") !== "true") {
  console.error(
    "Refusing to seed a non-local database. Re-run with --allow-remote only for a disposable staging project.",
  );
  process.exit(1);
}

const USERS = [
  ["admin@ajix.dev", "AJIX Platform Admin"],
  ["owner@falcon.dev", "Layla Haddad"],
  ["manager@falcon.dev", "Karim Nasser"],
  ["sara@falcon.dev", "Sara Ali"],
  ["rahul@falcon.dev", "Rahul Menon"],
  ["owner@oasis.dev", "Huda Rahman"],
  ["omar@oasis.dev", "Omar Farouk"],
  ["owner@nimbus.dev", "Daniel Pereira"],
];
const password = process.env.DEV_SEED_PASSWORD?.trim() || `Dev-${randomBytes(9).toString("base64url")}9`;
if (password.length < 10) {
  console.error("DEV_SEED_PASSWORD must be at least 10 characters.");
  process.exit(1);
}

const db = new pg.Client({
  connectionString: process.env.DATABASE_URL,
  ssl: local ? false : { rejectUnauthorized: false },
});
await db.connect();
try {
  const { rows } = await db.query("select 1 from public.organizations where slug = 'falcon-interiors'");
  if (rows.length) {
    console.log("Development seed already applied — nothing to do.");
    process.exit(0);
  }
  const admin = adminClient();
  for (const [email, name] of USERS) {
    const existing = await findUserByEmail(admin, email);
    if (existing) {
      await admin.auth.admin.updateUserById(existing.id, { password });
      continue;
    }
    const { error } = await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { full_name: name },
    });
    if (error) throw new Error(`Could not create ${email}: ${error.message}`);
  }
  await db.query("begin");
  await db.query("set local ajix.allow_dev_seed = 'on'");
  await db.query(readFileSync("supabase/seed.sql", "utf8"));
  await db.query("commit");
  console.log("\nDevelopment seed applied. Sign in with any of these accounts:");
  for (const [email] of USERS) console.log(`  ${email}`);
  console.log(`\nPassword for all seed accounts (this run only): ${password}`);
  console.log("The platform admin must enrol two-factor authentication on first sign-in.");
} catch (error) {
  await db.query("rollback").catch(() => {});
  console.error(`Seed failed: ${error.message}`);
  process.exit(1);
} finally {
  await db.end();
}
