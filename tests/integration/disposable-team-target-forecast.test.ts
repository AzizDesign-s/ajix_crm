import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { closePool, expectDbError, orgId, TEST_DATABASE_URL, userId, withSetup } from "./db-helpers";

const url = TEST_DATABASE_URL ? new URL(TEST_DATABASE_URL) : null;
const enabled =
  url?.hostname === "127.0.0.1" && url.port === "55439" && url.pathname === "/ajix_team_forecast_qa" && !url.search;
afterAll(closePool);
describe.skipIf(!enabled)("team monthly forecast and target", () => {
  it("calculates each fully authorized current team in its own target period and original currency", async () => {
    const org = await orgId("falcon-interiors"),
      foreign = await orgId("oasis-realty");
    const manager = await userId("manager@falcon.dev"),
      owner = await userId("owner@falcon.dev"),
      sara = await userId("sara@falcon.dev"),
      rahul = await userId("rahul@falcon.dev");
    let team: string, other: string, role: string, expected: number;
    await withSetup(
      async (db) => {
        const row = (
          await db.query(
            "select team_id,role_id from organization_memberships where organization_id=$1 and user_id=$2",
            [org, manager],
          )
        ).rows[0];
        team = row.team_id;
        role = row.role_id;
        other = (
          await db.query("select team_id from organization_memberships where organization_id=$1 and user_id=$2", [
            org,
            rahul,
          ])
        ).rows[0].team_id;
        expect(other).not.toBe(team);
        await db.query(
          "insert into role_permissions(organization_id,role_id,permission_key,scope) select $1,$2,k,'team'::public.record_scope from unnest(array['reports.read','deals.read']) k on conflict(role_id,permission_key) do update set scope='team'",
          [org, role],
        );
        await db.query("update organizations set currency='KWD',timezone='Asia/Dubai' where id=$1", [org]);
        await db.query(
          "update deals set deleted_at=now() where organization_id=$1 and currency='KWD' and deleted_at is null",
          [org],
        );
        const p = (
          await db.query(
            "select month_start::text,currency,timezone,(statement_timestamp() at time zone timezone)::date::text today from private.workspace_sales_target_period($1)",
            [org],
          )
        ).rows[0];
        await db.query(
          "insert into private.workspace_team_sales_targets(organization_id,team_id,month_start,currency,target,configured_by) values($1,$2,$4,'KWD',1000,$5),($1,$3,$4,'KWD',700,$5) on conflict(organization_id,team_id,month_start,currency) do update set target=excluded.target",
          [org, team, other, p.month_start, owner],
        );
        const stages = (
          await db.query(
            "select o.id as opened,o.pipeline_id,o.probability,(select w.id from pipeline_stages w where w.pipeline_id=o.pipeline_id and w.kind='won' limit 1) as won from pipeline_stages o where o.organization_id=$1 and o.kind='open' and exists(select 1 from pipeline_stages w where w.pipeline_id=o.pipeline_id and w.kind='won') limit 1",
            [org],
          )
        ).rows[0];
        expected = 250.005 + stages.probability;
        for (const [name, assignee, stage, value, prob, currency, date, deleted] of [
          ["Own booked", manager, stages.won, 150.25, null, "KWD", "$7::date", false],
          ["Peer booked", sara, stages.won, 20, null, "KWD", "$7::date", false],
          ["Own open", manager, stages.opened, 500.01, 50, "KWD", "$7::date", false],
          ["Peer fallback", sara, stages.opened, 100, null, "KWD", "$7::date", false],
          ["Other team open", rahul, stages.opened, 500, 80, "KWD", "$7::date", false],
          ["Other team won", rahul, stages.won, 125, null, "KWD", "$7::date", false],
          ["Unteamed owner", owner, stages.opened, 999, 100, "KWD", "$7::date", false],
          ["Unowned", null, stages.opened, 999, 100, "KWD", "$7::date", false],
          ["Overdue", sara, stages.opened, 999, 100, "KWD", "$7::date-1", false],
          [
            "Next month",
            sara,
            stages.opened,
            999,
            100,
            "KWD",
            "date_trunc('month',$7::date)+interval '1 month'",
            false,
          ],
          ["Undated", sara, stages.opened, 999, 100, "KWD", "nullif($7::date,$7::date)", false],
          ["Other FX", sara, stages.opened, 999, 100, "USD", "$7::date", false],
          ["Deleted", sara, stages.opened, 999, 100, "KWD", "$7::date", true],
          ["Future won", sara, stages.won, 999, null, "KWD", "$7::date", false],
        ] as const) {
          const d = await db.query(
            `insert into deals(organization_id,owner_id,pipeline_id,stage_id,name,currency,expected_close_date,value,probability,deleted_at) values($1,$2,$3,$4,$5,$6,${date},$8,$9,case when $10::boolean then now() else null end) returning id`,
            [
              org,
              assignee,
              stages.pipeline_id,
              stage,
              "QA " + name + " " + randomUUID(),
              currency,
              p.today,
              value,
              prob,
              deleted,
            ],
          );
          if (name === "Future won") {
            await db.query("select private.allow_workflow('deal_stage')");
            await db.query("update deals set won_at=now()+interval '1 hour' where id=$1", [d.rows[0].id]);
          }
        }
      },
      { email: "manager@falcon.dev", aal: "aal2" },
      async (db) => {
        const rpc = "select public.workspace_team_sales_targets($1) d";
        const read = async () => (await db.query(rpc, [org])).rows[0].d;
        let result = await read();
        expect(result).toMatchObject({ currency: "KWD", timezone: "Asia/Dubai", can_set: false, more: false });
        expect(result.rows.map((r: { id: string }) => r.id)).toEqual([team]);
        expect(result.rows[0]).toMatchObject({
          target: "1000.00",
          won: "170.25",
          forecast: {
            target: "1000.00",
            booked: "170.25",
            weighted: expected.toFixed(3),
            open_count: 2,
            projected: (170.25 + expected).toFixed(3),
            variance: (170.25 + expected - 1000).toFixed(3),
          },
        });
        await expectDbError(db, rpc, [foreign], /permission/i);
        await expectDbError(db, "select * from private.workspace_team_sales_targets", [], /permission/i);
        await db.query("reset role");
        await db.query(
          "insert into field_permissions(organization_id,role_id,entity,field,access) values($1,$2,'deal','probability','hidden') on conflict(role_id,entity,field) do update set access='hidden'",
          [org, role],
        );
        await db.query("set local role authenticated");
        expect((await read()).rows[0]).toMatchObject({ target: "1000.00", won: "170.25", forecast: null });
        await db.query("reset role");
        await db.query(
          "delete from field_permissions where organization_id=$1 and role_id=$2 and entity='deal' and field='probability'",
          [org, role],
        );
        await db.query(
          "insert into field_permissions(organization_id,role_id,entity,field,access) values($1,$2,'deal','owner_id','hidden') on conflict(role_id,entity,field) do update set access='hidden'",
          [org, role],
        );
        await db.query("set local role authenticated");
        await expectDbError(db, rpc, [org], /permission/i);
        await db.query("reset role");
        await db.query(
          "delete from field_permissions where organization_id=$1 and role_id=$2 and entity='deal' and field='owner_id'",
          [org, role],
        );
        await db.query(
          "delete from private.workspace_team_sales_targets where organization_id=$1 and team_id=$2 and month_start=$3 and currency='KWD'",
          [org, team, result.month],
        );
        await db.query(
          "update role_permissions set scope='own' where organization_id=$1 and role_id=$2 and permission_key='deals.read'",
          [org, role],
        );
        await db.query("set local role authenticated");
        await expectDbError(db, rpc, [org], /permission/i);
        // Organization-wide authorized admin sees the independently allocated second team target.
        await db.query("select set_config('request.jwt.claims',$1,true)", [
          JSON.stringify({ sub: owner, role: "authenticated", aal: "aal2" }),
        ]);
        result = await read();
        expect(result.rows.find((r: { id: string }) => r.id === team)).toMatchObject({
          target: null,
          forecast: { target: null, variance: null, booked: "170.25", weighted: expected.toFixed(3) },
        });
        expect(result.rows.find((r: { id: string }) => r.id === other)).toMatchObject({
          target: "700.00",
          forecast: {
            booked: "125.00",
            weighted: "400.000",
            open_count: 1,
            projected: "525.000",
            variance: "-175.000",
          },
        });
        // Reassigning the peer to another team changes current attribution, not the independently allocated target.
        await db.query("reset role");
        await db.query("update organization_memberships set team_id=$1 where organization_id=$2 and user_id=$3", [
          other,
          org,
          sara,
        ]);
        await db.query("set local role authenticated");
        result = await read();
        expect(result.rows.find((r: { id: string }) => r.id === team)).toMatchObject({
          target: null,
          forecast: { booked: "150.25", weighted: "250.005", open_count: 1 },
        });
        // Scope only covers the manager's actual current team, never reporting hierarchy.
        await db.query("reset role");
        await db.query(
          "update role_permissions set scope='team' where organization_id=$1 and role_id=$2 and permission_key='deals.read'",
          [org, role],
        );
        await db.query("set local role authenticated");
        await db.query("select set_config('request.jwt.claims',$1,true)", [
          JSON.stringify({ sub: manager, role: "authenticated", aal: "aal2" }),
        ]);
        result = await read();
        expect(result.rows.map((r: { id: string }) => r.id)).toEqual([team]);
        expect(result.rows[0].forecast).toMatchObject({ booked: "150.25", weighted: "250.005", open_count: 1 });
      },
    );
  });
});
