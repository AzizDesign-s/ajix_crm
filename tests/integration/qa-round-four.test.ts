import type { PoolClient } from "pg";
import { afterAll, describe, expect, it } from "vitest";
import { closePool, orgId, TEST_DATABASE_URL, userId, withSetup } from "./db-helpers";

afterAll(closePool);

const one = async (db: PoolClient, sql: string, params: unknown[] = []) => (await db.query(sql, params)).rows[0];

describe.skipIf(!TEST_DATABASE_URL)("fourth QA round", () => {
  it("finds a lead by its phone number however it is typed", async () => {
    const org = await orgId("falcon-interiors");
    await withSetup(
      async (db) => {
        await db.query(
          "update public.leads set phone='+971 55 777 4411' where id=(select id from public.leads where organization_id=$1 and deleted_at is null order by id limit 1)",
          [org],
        );
      },
      { email: "owner@falcon.dev" },
      async (db) => {
        for (const typed of ["055 777 4411", "+971557774411", "00971 55 777 4411"])
          expect(
            (await db.query("select * from public.global_search($1,$2)", [org, typed])).rowCount,
          ).toBeGreaterThanOrEqual(1);
      },
    );
  });

  it("tells the customer's managers, and nobody else, when the trial date changes", async () => {
    const org = await orgId("falcon-interiors");
    const owner = await userId("owner@falcon.dev");
    await withSetup(
      async (db) => {
        await db.query("delete from public.notifications where organization_id=$1", [org]);
        await db.query(
          "update public.subscriptions set trial_ends_at=coalesce(trial_ends_at,now())+interval '5 days',status='trialing' where organization_id=$1",
          [org],
        );
        const sent = (
          await db.query(
            "select user_id from public.notifications where organization_id=$1 and type='subscription.trial_changed'",
            [org],
          )
        ).rows.map((row) => row.user_id);
        expect(sent).toContain(owner);
        const outsiders = await one(
          db,
          "select count(*)::int n from unnest($2::uuid[]) u where not exists(select 1 from public.organization_memberships m where m.organization_id=$1 and m.user_id=u and m.status='active')",
          [org, sent],
        );
        expect(outsiders.n).toBe(0);
      },
      { email: "owner@falcon.dev" },
      async () => {},
    );
  });

  it("counts report months in the organization's own time zone", async () => {
    const org = await orgId("falcon-interiors");
    await withSetup(
      async (db) => {
        await db.query("update public.organizations set timezone='Asia/Dubai' where id=$1", [org]);
        await db.query("update public.leads set created_at='2026-06-15T10:00:00Z' where organization_id=$1", [org]);
        await db.query(
          "update public.leads set created_at='2026-05-31T21:00:00Z' where id=(select id from public.leads where organization_id=$1 and deleted_at is null order by id limit 1)",
          [org],
        );
      },
      { email: "owner@falcon.dev" },
      async (db) => {
        const rows = (
          await one(db, "select public.crm_report($1,'conversion','2026-05-01','2026-07-01','{}'::jsonb) r", [org])
        ).r;
        // 21:00 UTC on 31 May is 1 June in Dubai, so nothing is counted in May.
        expect(JSON.stringify(rows)).toContain("2026-06");
        expect(JSON.stringify(rows)).not.toContain("2026-05");
      },
    );
  });

  it("reports customer invoices to people who may see prices and to nobody outside the organization", async () => {
    const org = await orgId("falcon-interiors");
    const report = "select public.crm_report($1,'customer_invoices',now()-interval '90 days',now(),'{}'::jsonb) r";
    await withSetup(
      async () => {},
      { email: "owner@falcon.dev" },
      async (db) => {
        expect(Array.isArray((await one(db, report, [org])).r.rows)).toBe(true);
        const other = await one(db, "select gen_random_uuid() id");
        await db.query("savepoint outside");
        await expect(db.query(report, [other.id])).rejects.toThrow();
        await db.query("rollback to outside");
      },
    );
  });
});
