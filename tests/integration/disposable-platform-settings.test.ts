import { Pool } from "pg";
import { describe, expect, it } from "vitest";

const optedIn = process.env.AJIX_DISPOSABLE_SETTINGS_TEST === "1";
const suite = optedIn ? describe : describe.skip;

function isolatedConnection() {
  let url: URL;
  try {
    url = new URL(process.env.TEST_DATABASE_URL ?? "");
  } catch {
    throw new Error("A disposable loopback TEST_DATABASE_URL is required.");
  }
  if (
    !["postgres:", "postgresql:"].includes(url.protocol) ||
    !["127.0.0.1", "[::1]"].includes(url.hostname) ||
    !url.port ||
    url.search ||
    url.hash ||
    !/^\/ajix_(?:disposable|test|qa)(?:_[a-z0-9]+)*$/.test(url.pathname)
  ) {
    throw new Error("Use an explicitly named disposable AJIX database on a literal loopback address.");
  }
  return {
    host: url.hostname.replace(/[\[\]]/g, ""),
    port: Number(url.port),
    database: url.pathname.slice(1),
    user: decodeURIComponent(url.username),
    password: decodeURIComponent(url.password),
    ssl: false,
    max: 1,
    connectionTimeoutMillis: 4000,
    statement_timeout: 6000,
  };
}

/** Opt in only for a newly seeded disposable DB. All writes roll back. */
suite("disposable platform setting change and reversal", () => {
  it("persists both authorized transitions, audits them, and rolls back the test evidence", async () => {
    const pool = new Pool(isolatedConnection());
    try {
      const db = await pool.connect();
      try {
        await db.query("begin");
        const actor = (await db.query("select id from auth.users where email = 'admin@ajix.dev'")).rows[0]?.id;
        expect(actor, "fixture Super Admin must exist").toBeTruthy();
        const read = "select value ->> 'name' as name from public.platform_settings where key = 'identity'";
        const original = (await db.query(read)).rows[0]?.name;
        expect(typeof original).toBe("string");
        const replacement =
          original === "QA reversible AJIX name" ? "QA alternate AJIX name" : "QA reversible AJIX name";
        const audit = `select count(*)::int as n from public.audit_logs where actor_id = $1
          and action = 'platform_setting.updated' and entity_type = 'platform_settings' and summary = 'identity'
          and changes -> 'fields' = '["name"]'::jsonb`;
        const before = (await db.query(audit, [actor])).rows[0].n;
        await db.query("set local role authenticated");
        await db.query("select set_config('request.jwt.claims', $1, true)", [
          JSON.stringify({ sub: actor, role: "authenticated", aal: "aal2" }),
        ]);
        const patch = "select public.platform_settings_patch($1::jsonb)";
        const readRpc = "select public.platform_settings_read('identity') ->> 'name' as name";
        await db.query(patch, [JSON.stringify({ identity: { name: replacement } })]);
        expect((await db.query(readRpc)).rows[0].name).toBe(replacement);
        await db.query("reset role");
        expect((await db.query(read)).rows[0].name).toBe(replacement);
        await db.query("set local role authenticated");
        await db.query(patch, [JSON.stringify({ identity: { name: original } })]);
        expect((await db.query(readRpc)).rows[0].name).toBe(original);
        await db.query("reset role");
        expect((await db.query(read)).rows[0].name).toBe(original);
        expect((await db.query(audit, [actor])).rows[0].n).toBe(before + 2);
        await db.query("rollback");
        expect((await db.query(read)).rows[0].name).toBe(original);
        expect((await db.query(audit, [actor])).rows[0].n).toBe(before);
      } finally {
        await db.query("rollback").catch(() => {});
        db.release();
      }
    } finally {
      await pool.end();
    }
  });
});
