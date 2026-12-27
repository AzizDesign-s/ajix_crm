import { afterAll, describe, expect, it } from "vitest";
import { closePool, expectDbError, orgId, TEST_DATABASE_URL, userId, withSetup } from "./db-helpers";
const url = TEST_DATABASE_URL ? new URL(TEST_DATABASE_URL) : null;
const enabled =
  process.env.AJIX_DISPOSABLE_STAGE_TIMING === "1" &&
  url?.hostname === "127.0.0.1" &&
  url.port === "55439" &&
  url.pathname === "/ajix_stage_timing_qa" &&
  !url.search;
afterAll(closePool);
describe.skipIf(!enabled)("scope-safe recorded stage aging and velocity", () => {
  it("uses actual matching timestamps, excludes unknowns from averages and respects owner scope", async () => {
    const org = await orgId("falcon-interiors"),
      foreign = await orgId("oasis-realty");
    const sara = await userId("sara@falcon.dev"),
      peer = await userId("rahul@falcon.dev");
    let first: string, second: string;
    await withSetup(
      async (db) => {
        const pipeline = (
          await db.query(
            "insert into public.pipelines(organization_id,name) values($1,'Synthetic timing') returning id",
            [org],
          )
        ).rows[0].id;
        const stage = async (name: string) =>
          (
            await db.query(
              "insert into public.pipeline_stages(organization_id,pipeline_id,name) values($1,$2,$3) returning id",
              [org, pipeline, name],
            )
          ).rows[0].id;
        first = await stage("Timing first");
        second = await stage("Timing second");
        const make = async (owner: string) =>
          (
            await db.query(
              "insert into public.deals(organization_id,pipeline_id,stage_id,name,owner_id,currency,value) values($1,$2,$3,'Synthetic timing deal',$4,'USD',35) returning id",
              [org, pipeline, second, owner],
            )
          ).rows[0].id;
        const timed = await make(sara),
          missing = await make(sara),
          hidden = await make(peer);
        await db.query("delete from public.deal_stage_history where organization_id=$1 and deal_id in ($2,$3,$4)", [
          org,
          timed,
          missing,
          hidden,
        ]);
        const event =
          "insert into public.deal_stage_history(organization_id,deal_id,from_stage_id,to_stage_id,from_status,to_status,changed_at) values($1,$2,$3,$4,$5,'open',statement_timestamp()-make_interval(days=>$6))";
        await db.query(event, [org, timed, null, first, null, 10]);
        await db.query(event, [org, timed, first, second, "open", 3]);
        await db.query(event, [org, hidden, null, second, null, 18]);
        await db.query(
          `insert into public.role_permissions(organization_id,role_id,permission_key,scope)
     select m.organization_id,m.role_id,p.key,'own'::public.record_scope
       from public.organization_memberships m cross join unnest(array['deals.read','reports.read']) p(key)
     where m.organization_id=$1 and m.user_id=$2 on conflict(role_id,permission_key) do update set scope='own'`,
          [org, sara],
        );
        await db.query(
          "insert into public.field_permissions(organization_id,role_id,entity,field,access) select organization_id,role_id,'deal','value','hidden' from public.organization_memberships where organization_id=$1 and user_id=$2 on conflict(role_id,entity,field) do update set access='hidden'",
          [org, sara],
        );
      },
      { email: "sara@falcon.dev" },
      async (db) => {
        const sql = "select public.workspace_pipeline_stage_timing($1) data";
        const data = (await db.query(sql, [org])).rows[0].data;
        const a = data.rows.find((r: { id: string }) => r.id === first);
        const b = data.rows.find((r: { id: string }) => r.id === second);
        expect(a).toMatchObject({ exits_count: 1, missing_exit_count: 0, exit_average_seconds: 604800 });
        expect(b).toMatchObject({ open_count: 2, missing_count: 1 });
        expect(Math.abs(b.open_average_seconds - 259200)).toBeLessThan(30);
        expect(b).not.toHaveProperty("value");
        expect(b).not.toHaveProperty("currency");
        await expectDbError(db, sql, [foreign], /permission/i);
      },
    );
  });
});
