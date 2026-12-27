import type { PoolClient } from "pg";
import { afterAll, describe, expect, it } from "vitest";
import { closePool, expectDbError, orgId, TEST_DATABASE_URL, userId, withSetup } from "./db-helpers";

afterAll(closePool);
const call = async (db: PoolClient, sql: string, p: unknown[]) =>
  (await db.query(`select ${sql} data`, p)).rows[0].data;
const act = (db: PoolClient, sub: string, aal = "aal2") =>
  db.query("select set_config('request.jwt.claims',$1,true)", [JSON.stringify({ sub, role: "authenticated", aal })]);
// The disposable database has only a stub of Supabase Auth, without two-factor tables.
const verifyFactor = async (db: PoolClient, user: string) => {
  const present = await db.query("select to_regclass('auth.mfa_factors') is not null ok");
  if (!present.rows[0].ok)
    await db.query("create table auth.mfa_factors(id uuid primary key,user_id uuid not null,status text not null)");
  const real = await db.query(
    "select 1 from information_schema.columns where table_schema='auth' and table_name='mfa_factors' and column_name='factor_type'",
  );
  await db.query(
    real.rowCount
      ? "insert into auth.mfa_factors(id,user_id,status,factor_type,created_at,updated_at) values(gen_random_uuid(),$1,'verified','totp',now(),now())"
      : "insert into auth.mfa_factors(id,user_id,status) values(gen_random_uuid(),$1,'verified')",
    [user],
  );
};

describe.skipIf(!TEST_DATABASE_URL)("build batch three", () => {
  it("runs an access review only for a verified administrator and signs off every active member", async () => {
    const org = await orgId("falcon-interiors"),
      owner = await userId("owner@falcon.dev"),
      sara = await userId("sara@falcon.dev"),
      foreign = await userId("owner@oasis.dev");
    await withSetup(
      async (db) => {
        await verifyFactor(db, owner);
        await verifyFactor(db, foreign);
        await db.query("delete from private.workspace_access_reviews where organization_id=$1", [org]);
      },
      { email: "owner@falcon.dev" },
      async (db) => {
        const sql = "select public.workspace_access_review($1,$2,$3,$4,$5,$6) data";
        const run = async (...p: unknown[]) =>
          (await db.query(sql, [org, ...p, ...Array(5 - p.length).fill(null)])).rows[0].data;
        await act(db, owner, "aal1");
        await expectDbError(db, sql, [org, "read", null, null, null, null], /permission/i);
        for (const user of [sara, foreign]) {
          await act(db, user);
          await expectDbError(db, sql, [org, "read", null, null, null, null], /permission/i);
        }
        await act(db, owner);
        const { open } = await run("start");
        await expectDbError(db, sql, [org, "start", null, null, null, null], /already open/i);
        await expectDbError(db, sql, [org, "complete", open.id, null, null, 90], /every active member/i);
        await expectDbError(db, sql, [org, "decide", sara, open.items[0].membership, "keep", null], /changed/i);
        for (const item of open.items) await run("decide", open.id, item.membership, item.mine ? "keep" : "change");
        const done = await run("complete", open.id, null, null, 90);
        expect(done.open).toBeNull();
        expect(done.history[0]).toMatchObject({ kept: 1, changed: open.items.length - 1 });
      },
    );
  });

  it("tells a member about a role change", async () => {
    const org = await orgId("falcon-interiors"),
      sara = await userId("sara@falcon.dev");
    await withSetup(
      async (db) => {
        await db.query(
          "update public.organization_memberships m set role_id=(select r.id from public.organization_roles r where r.organization_id=$1 and not r.is_superuser and r.archived_at is null and r.id<>m.role_id order by r.name limit 1) where m.organization_id=$1 and m.user_id=$2",
          [org, sara],
        );
      },
      { email: "sara@falcon.dev" },
      async (db) => {
        const found = await db.query("select title,link from public.notifications where type='security.role_changed'");
        expect(found.rows[0]).toMatchObject({ link: "/app/security" });
      },
    );
  });

  it("stops only muted categories, for that person", async () => {
    const org = await orgId("falcon-interiors"),
      owner = await userId("owner@falcon.dev"),
      sara = await userId("sara@falcon.dev");
    await withSetup(
      async () => {},
      { email: "sara@falcon.dev" },
      async (db) => {
        expect(await call(db, "public.workspace_notification_choices($1,$2)", [org, ["mentions", "mentions"]])).toEqual(
          ["mentions"],
        );
        await expectDbError(db, "select public.workspace_notification_choices($1,$2)", [org, ["security"]], /invalid/i);
        await db.query("reset role");
        const add = async (user: string, type: string) =>
          (
            await db.query(
              "insert into public.notifications(organization_id,user_id,type,title) values($1,$2,$3,'QA') returning id",
              [org, user, type],
            )
          ).rowCount;
        expect(await add(sara, "mention.note")).toBe(0);
        expect(await add(sara, "security.role_changed")).toBe(1);
        expect(await add(sara, "task.overdue")).toBe(1);
        expect(await add(owner, "mention.note")).toBe(1);
      },
    );
  });

  it("reminds only eligible approvers, once per interval, and keeps the caller's identity", async () => {
    const org = await orgId("falcon-interiors"),
      owner = await userId("owner@falcon.dev"),
      sara = await userId("sara@falcon.dev");
    await withSetup(
      async () => {},
      { email: "owner@falcon.dev" },
      async (db) => {
        expect(await call(db, "public.workspace_approval_timing($1,true,2,48)", [org])).toEqual({
          remind_hours: 2,
          deadline_hours: 48,
        });
        await act(db, sara);
        await expectDbError(db, "select public.workspace_approval_timing($1,true,2,48)", [org], /permission/i);
        await expectDbError(db, "select public.emit_workspace_due_notices(10)", [], /permission/i);
        await db.query("reset role");
        await db.query("select set_config('request.jwt.claims','',true)");
        const q = (
          await db.query(
            "select a.id from public.quotation_approvals a join public.quotations q on q.id=a.quotation_id where a.organization_id=$1 and a.decision='pending' and q.internal_status='pending_approval' and q.deleted_at is null limit 1",
            [org],
          )
        ).rows[0];
        if (q)
          await db.query("update public.quotation_approvals set requested_at=now()-interval '5 hours' where id=$1", [
            q.id,
          ]);
        await db.query("select public.emit_workspace_due_notices(500)");
        expect((await db.query("select auth.uid() id")).rows[0].id).toBeNull();
        expect((await db.query("select public.emit_workspace_due_notices(500) n")).rows[0].n).toBe(0);
        const told = await db.query(
          "select distinct user_id from public.notifications where organization_id=$1 and type='quotation.approval_reminder'",
          [org],
        );
        expect(told.rows.map((r) => r.user_id)).not.toContain(sara);
        if (q) expect(told.rows.map((r) => r.user_id)).toContain(owner);
      },
    );
  });

  it("lists integrations without tokens and limits who records an expiry", async () => {
    const org = await orgId("falcon-interiors"),
      sara = await userId("sara@falcon.dev");
    let id = "";
    await withSetup(
      async (db) => {
        id = (
          await db.query(
            "insert into public.meta_page_connections(organization_id,page_id,page_name,access_token_ciphertext) values($1,'9a26','QA page','sealed-value') returning id",
            [org],
          )
        ).rows[0].id;
      },
      { email: "owner@falcon.dev" },
      async (db) => {
        const day = (await db.query("select (current_date+3)::text d")).rows[0].d;
        await db.query("select public.workspace_set_integration_expiry($1,$2,$3)", [org, id, day]);
        const list = await call(db, "public.workspace_integration_directory($1)", [org]);
        expect(list.meta).toContainEqual(expect.objectContaining({ id, name: "QA page", expires_on: day }));
        expect(JSON.stringify(list)).not.toContain("sealed-value");
        await act(db, sara);
        await expectDbError(db, "select public.workspace_integration_directory($1)", [org], /permission/i);
        await expectDbError(db, "select public.workspace_set_integration_expiry($1,$2,null)", [org, id], /permission/i);
        await db.query("reset role");
        await db.query("select public.emit_workspace_due_notices(500)");
        const told = await db.query(
          "select title from public.notifications where type='security.credential_expiring' and organization_id=$1",
          [org],
        );
        expect(told.rows.length).toBeGreaterThan(0);
      },
    );
  });
});
