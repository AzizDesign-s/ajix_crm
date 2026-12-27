import { afterAll, describe, expect, it } from "vitest";
import { closePool, expectDbError, orgId, TEST_DATABASE_URL, userId, withSetup } from "./db-helpers";
const url = TEST_DATABASE_URL ? new URL(TEST_DATABASE_URL) : null;
const enabled =
  url?.hostname === "127.0.0.1" &&
  url.port === "55439" &&
  url.pathname === "/ajix_workspace_full_1348_qa" &&
  !url.search;
afterAll(closePool);

describe.skipIf(!enabled)("workspace dashboard won deal averages", () => {
  it("averages only own permitted wins, separates currencies from elapsed duration and hides restricted dependencies", async () => {
    const org = await orgId("oasis-realty"),
      other = await orgId("falcon-interiors"),
      actor = await userId("omar@oasis.dev"),
      peer = await userId("owner@oasis.dev");
    let role = "";
    await withSetup(
      async (db) => {
        role = (
          await db.query(
            "insert into public.organization_roles(organization_id,key,name,rank) values($1,'qa_dashboard_average','QA deal averages',5) returning id",
            [org],
          )
        ).rows[0].id;
        await db.query(
          "insert into public.role_permissions(organization_id,role_id,permission_key,scope) values($1,$2,'dashboard.read','own'),($1,$2,'deals.read','own')",
          [org, role],
        );
        await db.query(
          "update public.organization_memberships set role_id=$1 where organization_id=$2 and user_id=$3",
          [role, org, actor],
        );
      },
      { email: "omar@oasis.dev", aal: "aal2" },
      async (db) => {
        const read = async (target = org) =>
          (
            await db.query(
              "select public.workspace_dashboard_deal_averages($1,now()-interval '1 minute',now()+interval '1 minute') as v",
              [target],
            )
          ).rows[0].v;
        const act = async () => {
          await db.query("set local role authenticated");
          await db.query("select set_config('request.jwt.claims',$1,true)", [
            JSON.stringify({ sub: actor, role: "authenticated", aal: "aal2" }),
          ]);
        };
        expect(await read()).toMatchObject({
          average_size: { count: 0, value: null },
          average_cycle: { count: 0, days: null },
        });
        await db.query("reset role");
        const stage = (
          await db.query(
            "select pipeline_id,id from public.pipeline_stages where organization_id=$1 and kind='won' limit 1",
            [org],
          )
        ).rows[0];
        const currency = (await db.query("select btrim(currency) as c from public.organizations where id=$1", [org]))
          .rows[0].c;
        const foreign = currency === "USD" ? "AED" : "USD";
        await db.query(
          `insert into public.deals(organization_id,owner_id,pipeline_id,stage_id,name,value,currency,created_at) values
        ($1,$2,$4,$5,'QA workspace won one',20,$6,now()-interval '2 days'),
        ($1,$2,$4,$5,'QA workspace won two',40,$6,now()-interval '4 days'),
        ($1,$2,$4,$5,'QA another currency won',900,$7,now()-interval '6 days'),
        ($1,$3,$4,$5,'QA peer won',500,$6,now()-interval '10 days')`,
          [org, actor, peer, stage.pipeline_id, stage.id, currency, foreign],
        );
        await act();
        const after = await read();
        expect(after.average_size.count).toBe(2);
        expect(Number(after.average_size.value)).toBe(30);
        expect(after.average_cycle.count).toBe(3);
        expect(Number(after.average_cycle.days)).toBe(4);
        await expectDbError(
          db,
          "select public.workspace_dashboard_deal_averages($1,now()-interval '1 day',now())",
          [other],
          /permission/i,
        );
        await db.query("reset role");
        await db.query(
          "insert into public.field_permissions(organization_id,role_id,entity,field,access) values($1,$2,'deal','value','hidden')",
          [org, role],
        );
        await act();
        expect(await read()).toMatchObject({ average_size: null, average_cycle: after.average_cycle });
        await db.query("reset role");
        await db.query(
          "insert into public.field_permissions(organization_id,role_id,entity,field,access) values($1,$2,'deal','created_at','hidden')",
          [org, role],
        );
        await act();
        expect(await read()).toEqual({ average_size: null, average_cycle: null });
      },
    );
  });
});
