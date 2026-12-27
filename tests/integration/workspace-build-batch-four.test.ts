import type { PoolClient } from "pg";
import { afterAll, describe, expect, it } from "vitest";
import { closePool, expectDbError, orgId, TEST_DATABASE_URL, userId, withSetup } from "./db-helpers";

afterAll(closePool);
const call = async (db: PoolClient, sql: string, p: unknown[]) =>
  (await db.query(`select ${sql} data`, p)).rows[0].data;
const act = (db: PoolClient, sub: string) =>
  db.query("select set_config('request.jwt.claims',$1,true)", [
    JSON.stringify({ sub, role: "authenticated", aal: "aal2" }),
  ]);

describe.skipIf(!TEST_DATABASE_URL)("build batch four", () => {
  it("totals every readable open deal and measures stage conversion", async () => {
    const org = await orgId("falcon-interiors"),
      foreign = await userId("owner@oasis.dev");
    let pipeline = "";
    await withSetup(
      async (db) => {
        pipeline = (await db.query("select id from public.pipelines where organization_id=$1 and is_default", [org]))
          .rows[0].id;
      },
      { email: "owner@falcon.dev" },
      async (db) => {
        const data = await call(db, "public.workspace_pipeline_insight($1,$2,365)", [org, pipeline]);
        const direct = (
          await db.query(
            "select count(*)::int deals,sum(value)::float total from public.deals where organization_id=$1 and pipeline_id=$2 and status='open' and deleted_at is null",
            [org, pipeline],
          )
        ).rows[0];
        expect(data.open_count).toBe(direct.deals);
        expect(data.totals.reduce((n: number, r: { total: number }) => n + r.total, 0)).toBeCloseTo(direct.total, 2);
        for (const s of data.stages) {
          expect(s.advanced).toBeLessThanOrEqual(s.entered);
          expect(s.won).toBeLessThanOrEqual(s.entered);
        }
        await expectDbError(
          db,
          "select public.workspace_pipeline_insight($1,$2,7)",
          [org, pipeline],
          /invalid period/i,
        );
        await act(db, foreign);
        await expectDbError(db, "select public.workspace_pipeline_insight($1,$2,90)", [org, pipeline], /permission/i);
      },
    );
  });

  it("shows activity comments in the record timeline only to people who may read them", async () => {
    const org = await orgId("falcon-interiors"),
      owner = await userId("owner@falcon.dev"),
      foreign = await userId("owner@oasis.dev");
    let deal = "";
    await withSetup(
      async (db) => {
        deal = (
          await db.query("select id from public.deals where organization_id=$1 and deleted_at is null limit 1", [org])
        ).rows[0].id;
        const activity = (
          await db.query(
            "insert into public.activities(organization_id,type,subject,owner_id,deal_id) values($1,'task','QA batch four',$2,$3) returning id",
            [org, owner, deal],
          )
        ).rows[0].id;
        await db.query(
          "insert into private.workspace_activity_comments(organization_id,activity_id,author_id,body) values($1,$2,$3,'QA timeline comment')",
          [org, activity, owner],
        );
      },
      { email: "owner@falcon.dev" },
      async (db) => {
        const rows = await call(db, "public.record_timeline('deals',$1)", [deal]);
        expect(rows).toContainEqual(
          expect.objectContaining({
            kind: "comment",
            title: "QA batch four",
            body: "QA timeline comment",
            actor_id: owner,
          }),
        );
        await act(db, foreign);
        const seen = await db
          .query("select * from private.record_comment_history($1,'deals',$2)", [org, deal])
          .catch(() => null);
        expect(seen?.rows ?? []).toEqual([]);
      },
    );
  });

  it("saves a billing contact for settings managers and lets platform billing staff only read it", async () => {
    const org = await orgId("falcon-interiors"),
      sara = await userId("sara@falcon.dev"),
      foreign = await userId("owner@oasis.dev");
    await withSetup(
      async () => {},
      { email: "owner@falcon.dev" },
      async (db) => {
        const save = "select public.workspace_billing_contact($1,true,$2)";
        const contact = {
          name: " QA Accounts ",
          email: "Accounts@Example.test",
          phone: "",
          address: "QA street",
          city: "Dubai",
        };
        const saved = await call(db, "public.workspace_billing_contact($1,true,$2)", [org, contact]);
        expect(saved).toMatchObject({
          name: "QA Accounts",
          email: "accounts@example.test",
          phone: null,
          address: "QA street",
          city: "Dubai",
        });
        await expectDbError(db, save, [org, { ...contact, email: "bad" }], /valid billing/i);
        for (const user of [sara, foreign]) {
          await act(db, user);
          await expectDbError(db, "select public.workspace_billing_contact($1)", [org], /permission/i);
          await expectDbError(db, "select public.workspace_billing_history($1,0)", [org], /permission/i);
          await expectDbError(db, "select public.workspace_storage_breakdown($1)", [org], /permission/i);
        }
        await db.query("reset role");
        const staff = (
          await db
            .query("select user_id from public.platform_staff limit 1")
            .catch(() => ({ rows: [] as { user_id: string }[] }))
        ).rows[0]?.user_id;
        if (!staff) return;
        await db.query("set local role authenticated");
        await act(db, staff);
        const allowed = (
          await db
            .query("select private.has_platform_permission('billing.read') ok")
            .catch(() => ({ rows: [{ ok: false }] }))
        ).rows[0].ok;
        if (allowed)
          expect(await call(db, "public.workspace_billing_contact($1)", [org])).toMatchObject({ name: "QA Accounts" });
        await expectDbError(db, save, [org, null], /permission/i);
      },
    );
  });

  it("lists billing events without drafts and returns own job details and storage", async () => {
    const org = await orgId("falcon-interiors"),
      foreign = await userId("owner@oasis.dev");
    await withSetup(
      async () => {},
      { email: "owner@falcon.dev" },
      async (db) => {
        const history = await call(db, "public.workspace_billing_history($1,0)", [org]);
        const issued = await db.query(
          "select count(*)::int n from public.billing_invoices where organization_id=$1 and status<>'draft' and issued_at is not null",
          [org],
        );
        expect(history.rows.length).toBeLessThanOrEqual(25);
        expect(history.total).toBeGreaterThanOrEqual(issued.rows[0].n);
        const job = await call(db, "public.workspace_own_job($1)", [org]);
        expect(job.role).toBeTruthy();
        const direct = await db.query(
          "select coalesce(sum(size_bytes),0)::float n from public.attachments where organization_id=$1 and deleted_at is null",
          [org],
        );
        const storage = await call(db, "public.workspace_storage_breakdown($1)", [org]);
        expect(storage.reduce((n: number, r: { bytes: number }) => n + r.bytes, 0)).toBe(direct.rows[0].n);
        await act(db, foreign);
        await expectDbError(db, "select public.workspace_own_job($1)", [org], /permission/i);
      },
    );
  });
});
