import { afterAll, describe, expect, it } from "vitest";
import { closePool, orgId, TEST_DATABASE_URL, withSetup } from "./db-helpers";
const url = TEST_DATABASE_URL ? new URL(TEST_DATABASE_URL) : null;
afterAll(closePool);
describe.skipIf(!url || !["localhost", "127.0.0.1", "[::1]"].includes(url.hostname) || Boolean(url.search))(
  "dashboard currency isolation",
  () => {
    it("counts open deals but never sums another currency into workspace monetary metrics", async () => {
      const org = await orgId("falcon-interiors");
      let expectedValue = 0,
        expectedCount = 0;
      await withSetup(
        async (db) => {
          const { currency, owner_user_id } = (
            await db.query("select currency,owner_user_id from organizations where id=$1", [org])
          ).rows[0]!;
          const stage = (
            await db.query(
              "select s.id,s.pipeline_id from pipeline_stages s join pipelines p on p.id=s.pipeline_id where s.organization_id=$1 and s.kind='open' and p.archived_at is null limit 1",
              [org],
            )
          ).rows[0]!;
          const before = (
            await db.query(
              "select count(*) as total,coalesce(sum(value) filter(where currency=$2),0) as amount from deals where organization_id=$1 and status='open' and deleted_at is null",
              [org, currency],
            )
          ).rows[0]!;
          expectedValue = Number(before.amount) + 25;
          expectedCount = Number(before.total) + 2;
          await db.query(
            "insert into deals(organization_id,name,pipeline_id,stage_id,owner_id,currency,value) values($1,'QA foreign currency',$2,$3,$4,$5,500000),($1,'QA workspace currency',$2,$3,$4,$6,25)",
            [org, stage.pipeline_id, stage.id, owner_user_id, currency === "USD" ? "AED" : "USD", currency],
          );
        },
        { email: "owner@falcon.dev" },
        async (db) => {
          const d = (await db.query("select crm_dashboard($1,now()-interval '90 days',now()) as d", [org])).rows[0]!.d;
          expect(Number(d.deals.pipeline_value)).toBe(expectedValue);
          expect(Number(d.deals.active)).toBe(expectedCount);
        },
      );
    });
  },
);
