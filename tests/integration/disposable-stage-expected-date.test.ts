import { afterAll, describe, expect, it } from "vitest";
import { closePool, expectDbError, orgId, TEST_DATABASE_URL, userId, withSetup } from "./db-helpers";
const url = TEST_DATABASE_URL ? new URL(TEST_DATABASE_URL) : null;
const enabled =
  process.env.AJIX_DISPOSABLE_PIPELINE_DATE === "1" &&
  url?.hostname === "127.0.0.1" &&
  url.port === "55439" &&
  url.pathname === "/ajix_pipeline_date_qa" &&
  !url.search;
afterAll(closePool);
describe.skipIf(!enabled)("configured pipeline entry date", () => {
  it("requires expected date for create, move and reopen without changing existing rows", async () => {
    const org = await orgId("falcon-interiors"),
      owner = await userId("owner@falcon.dev");
    let pipeline: string, start: string, target: string, lost: string, existing: string, open: string, closed: string;
    const insert =
      "insert into public.deals(organization_id,pipeline_id,stage_id,name,owner_id,expected_close_date,lost_reason) values($1,$2,$3,$4,$5,$6,$7) returning id";
    await withSetup(
      async (db) => {
        pipeline = (
          await db.query("insert into public.pipelines(organization_id,name) values($1,'QA stage date') returning id", [
            org,
          ])
        ).rows[0].id;
        const stage = async (name: string, kind: string) =>
          (
            await db.query(
              "insert into public.pipeline_stages(organization_id,pipeline_id,name,kind) values($1,$2,$3,$4) returning id",
              [org, pipeline, name, kind],
            )
          ).rows[0].id;
        start = await stage("QA Initial", "open");
        target = await stage("QA Requires date", "open");
        lost = await stage("QA Closed lost", "lost");
        const deal = async (id: string, name: string, reason: string | null) =>
          (await db.query(insert, [org, pipeline, id, name, owner, null, reason])).rows[0].id;
        existing = await deal(target, "Grandfathered", null);
        open = await deal(start, "Open deal", null);
        closed = await deal(lost, "Lost deal", "Budget");
      },
      { email: "owner@falcon.dev" },
      async (db) => {
        await db.query(
          "update public.pipeline_stages set required_fields=array['expected_close_date'] where organization_id=$1 and pipeline_id=$2 and id=$3",
          [org, pipeline, target],
        );
        await expectDbError(
          db,
          insert,
          [org, pipeline, target, "Incomplete", owner, null, null],
          /expected close date/i,
        );
        await expectDbError(
          db,
          insert,
          [org, pipeline, target, "Infinite", owner, "infinity", null],
          /expected close date/i,
        );
        expect(
          (await db.query(insert, [org, pipeline, target, "Complete", owner, "2027-03-01", null])).rows,
        ).toHaveLength(1);
        await db.query("update public.deals set name='Existing deal can be edited' where id=$1", [existing]);
        await expectDbError(db, "select public.move_deal_stage($1,$2)", [open, target], /expected_close_date/i);
        await expectDbError(db, "select public.reopen_deal($1,$2)", [closed, target], /expected close date/i);
        await db.query("update public.deals set expected_close_date='2027-03-01' where id in ($1,$2)", [open, closed]);
        expect(
          (await db.query("select public.move_deal_stage($1,$2) data", [open, target])).rows[0]?.data.stage_id,
        ).toBe(target);
        expect((await db.query("select public.reopen_deal($1,$2) data", [closed, target])).rows[0]?.data.stage_id).toBe(
          target,
        );
      },
    );
  });
});
