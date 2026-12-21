import { Pool } from "pg";
import { describe, expect, it } from "vitest";

const optedIn = process.env.AJIX_DISPOSABLE_INTEGRATIONS_TEST === "1";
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

/** Run only on a newly seeded, disposable PostgreSQL DB; never start the worker. */
suite("disposable provider-free job retry", () => {
  it("requeues an authorized failed job, records one audit event, and rolls back", async () => {
    const pool = new Pool(isolatedConnection());
    try {
      const db = await pool.connect();
      try {
        await db.query("begin");
        const actor = (await db.query("select id from auth.users where email = 'admin@ajix.dev'")).rows[0]?.id;
        expect(actor, "fixture Super Admin must exist").toBeTruthy();
        const id = (
          await db.query(
            "insert into public.background_jobs(type,status,attempts,last_error,run_at) values ('qa_acceptance_noop','failed',2,'synthetic failure',now()+interval '1 day') returning id",
          )
        ).rows[0].id;
        const read =
          "select status, attempts, last_error, run_at = now() as due_now, completed_at from public.background_jobs where id=$1";
        const audit =
          "select actor_id from public.audit_logs where action='job.retried' and entity_type='background_jobs' and entity_id=$1";
        const retry = "select public.retry_job($1)";
        await db.query("set local role authenticated");
        await db.query("select set_config('request.jwt.claims', $1, true)", [
          JSON.stringify({ sub: actor, role: "authenticated", aal: "aal2" }),
        ]);
        await db.query(retry, [id]);

        await db.query("savepoint duplicate_retry");
        await expect(db.query(retry, [id])).rejects.toThrow("Only failed jobs can be retried.");
        await db.query("rollback to savepoint duplicate_retry");
        await db.query("reset role");
        expect((await db.query(read, [id])).rows).toEqual([
          { status: "queued", attempts: 0, last_error: null, due_now: true, completed_at: null },
        ]);
        expect((await db.query(audit, [id])).rows).toEqual([{ actor_id: actor }]);
        await db.query("rollback");
        expect((await db.query(read, [id])).rows).toEqual([]);
        expect((await db.query(audit, [id])).rows).toEqual([]);
      } finally {
        await db.query("rollback").catch(() => {});
        db.release();
      }
    } finally {
      await pool.end();
    }
  });
});
